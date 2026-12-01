<?php
/**
 * common.php - shared code for every file in api/.
 * 1. JSON replies   2. Database (PDO)   3. Validation   4. University API + data mapping
 */
require __DIR__ . '/../config.php';

// Never show raw PHP errors to the user; they go to the XAMPP error log instead.
ini_set('display_errors', '0');
error_reporting(E_ALL);
header('Content-Type: application/json; charset=utf-8');

const STATUSES = ['Interested', 'Applied', 'Accepted'];
const PERSONAL_FIELDS = ['status', 'course', 'deadline', 'priority', 'notes'];

/* ---------- 1. JSON replies ---------- */

// Sends a JSON reply with an HTTP status code, then stops the script.
function send(int $status, array $data): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// Any unexpected error becomes a clean 500 reply instead of a PHP error page.
set_exception_handler(function (Throwable $e) {
    error_log($e);
    send(500, ['error' => 'Something went wrong on the server. Please try again.']);
});

// Reads the JSON body of a POST/PUT/PATCH request into an array.
function body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return [];
    $data = json_decode($raw, true);
    if (!is_array($data)) send(400, ['error' => 'The request body must be valid JSON.']);
    return $data;
}

/* ---------- 2. Database ---------- */

// Opens one PDO connection and reuses it. PDO + prepared statements = no SQL injection.
function db(): PDO {
    static $pdo = null;
    if ($pdo === null) {
        try {
            $pdo = new PDO('mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
        } catch (PDOException $e) {
            error_log($e);
            send(500, ['error' => 'Cannot connect to the database. Is MySQL running in XAMPP, and did you run database.sql?']);
        }
    }
    return $pdo;
}

// Makes numbers real numbers in the JSON (MySQL returns them as text).
function clean(array $row): array {
    $row['id'] = (int) $row['id'];
    $row['priority'] = (int) $row['priority'];
    return $row;
}

// Gets one saved school by id, or replies 404.
function find_school(int $id): array {
    $stmt = db()->prepare('SELECT * FROM schools WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) send(404, ['error' => 'That school is not in your shortlist.']);
    return clean($row);
}

// Reads ?id= from the URL. Returns null if missing; replies 400 if not a positive whole number.
function id_param(): ?int {
    if (!isset($_GET['id'])) return null;
    $id = filter_var($_GET['id'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($id === false) send(400, ['error' => 'id must be a positive whole number.']);
    return $id;
}

/* ---------- 3. Validation of the personal fields ---------- */

// $partial = true for PATCH (check only the fields sent); false for POST/PUT (all fields, defaults if missing).
// Returns [clean values, errors]. errors is empty when everything is valid.
function validate_personal(array $in, bool $partial): array {
    $out = [];
    $err = [];
    $has = fn($key) => !$partial || array_key_exists($key, $in);

    if ($has('status')) {
        $v = $in['status'] ?? 'Interested';
        if (!is_string($v) || !in_array($v, STATUSES, true)) $err['status'] = 'Status must be Interested, Applied or Accepted.';
        else $out['status'] = $v;
    }
    if ($has('course')) {
        $v = $in['course'] ?? '';
        if (!is_string($v)) $err['course'] = 'Course must be text.';
        elseif (mb_strlen(trim($v)) > 100) $err['course'] = 'Course must be 100 characters or less.';
        else $out['course'] = trim($v) === '' ? null : trim($v);
    }
    if ($has('deadline')) {
        $v = $in['deadline'] ?? '';
        if ($v === '' || $v === null) {
            $out['deadline'] = null;
        } elseif (is_string($v) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            $out['deadline'] = $v; // a real calendar date, e.g. not 2027-02-30
        } else {
            $err['deadline'] = 'Deadline must be a real date in YYYY-MM-DD format.';
        }
    }
    if ($has('priority')) {
        $v = $in['priority'] ?? 3;
        $n = is_bool($v) ? false : filter_var($v, FILTER_VALIDATE_INT);
        if ($n === false || $n < 1 || $n > 5) $err['priority'] = 'Priority must be from 1 to 5.';
        else $out['priority'] = $n;
    }
    if ($has('notes')) {
        $v = $in['notes'] ?? '';
        if (!is_string($v)) $err['notes'] = 'Notes must be text.';
        elseif (mb_strlen(trim($v)) > 500) $err['notes'] = 'Notes must be 500 characters or less.';
        else $out['notes'] = trim($v) === '' ? null : trim($v);
    }
    return [$out, $err];
}

/* ---------- 4. University API (third-party) + data mapping ---------- */

/**
 * DATA MAPPING: one API result -> our format.
 *   name            -> name            (trimmed, extra spaces removed)
 *   domains[0]      -> domain, school_key (lowercase; key = lowercase name if no domain)
 *   web_pages[0]    -> website         (only http/https links kept)
 *   host of website -> display_domain  ("www." removed; falls back to domain)
 *   state-province  -> region          (null or empty = not listed)
 * Older API versions used "domain"/"web_page" (single text), so those are accepted too.
 */
function map_school(array $u): array {
    $name = trim(preg_replace('/\s+/', ' ', (string) $u['name']));
    $domains = $u['domains'] ?? (isset($u['domain']) ? [$u['domain']] : []);
    $pages = $u['web_pages'] ?? (isset($u['web_page']) ? [$u['web_page']] : []);
    $domains = array_values(array_filter((array) $domains, 'is_string'));
    $pages = array_values(array_filter((array) $pages, 'is_string'));

    $domain = $domains ? strtolower(trim($domains[0])) : null;
    $website = ($pages && preg_match('#^https?://#i', trim($pages[0]))) ? trim($pages[0]) : null;
    $host = $website ? preg_replace('/^www\./', '', strtolower((string) parse_url($website, PHP_URL_HOST))) : '';
    $region = $u['state-province'] ?? null;
    $region = (is_string($region) && trim($region) !== '') ? trim($region) : null;

    return [
        'school_key' => $domain ?: strtolower($name),
        'name' => $name,
        'country' => 'Philippines',
        'domain' => $domain,
        'display_domain' => $host ?: $domain,
        'website' => $website,
        'region' => $region,
    ];
}

/**
 * Searches the University API: GET /search?name=...&country=Philippines
 * Replies 504 on timeout and 502 if the API fails, so callers only get good data.
 * Returns mapped schools, Philippines only.
 */
function uni_search(string $name): array {
    $url = UNI_API . '?' . http_build_query(['name' => $name, 'country' => 'Philippines']);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,          // give us the body as a string
        CURLOPT_TIMEOUT => API_TIMEOUT,          // whole request max 10 s
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
        CURLOPT_USERAGENT => 'ShortlistPH/1.0 (ITE 109 student project)',
    ]);
    $raw = curl_exec($ch);
    $errno = curl_errno($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);

    if ($errno === CURLE_OPERATION_TIMEDOUT) {
        send(504, ['error' => 'The university service took too long to respond. Please try again.']);
    }
    if ($errno !== 0 || $code !== 200) {
        error_log("University API failed: curl $errno, HTTP $code");
        send(502, ['error' => "We couldn't reach the university service. Please try again in a moment."]);
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        send(502, ['error' => 'The university service sent data in an unexpected format.']);
    }

    $schools = [];
    foreach ($data as $u) {
        // Philippines only: ignore anything else, and skip broken entries.
        if (is_array($u) && ($u['country'] ?? '') === 'Philippines' && !empty($u['name'])) {
            $schools[] = map_school($u);
        }
    }
    return $schools;
}