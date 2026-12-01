<?php
/**
 * GET api/search.php?q=xavier&page=1
 * Searches the University API (Philippines only) and marks schools already saved.
 */
require __DIR__ . '/../includes/common.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    send(405, ['error' => 'Use GET to search.']);
}

$q = trim((string) ($_GET['q'] ?? ''));
if (mb_strlen($q) < 2) send(400, ['error' => 'Please type at least 2 letters.', 'fields' => ['q' => 'Please type at least 2 letters.']]);
if (mb_strlen($q) > 100) send(400, ['error' => 'Search text must be 100 characters or less.', 'fields' => ['q' => 'Too long.']]);
$page = filter_var($_GET['page'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 1;

$all = uni_search($q);          // GET from the third-party API
$perPage = 12;
$total = count($all);
$results = array_slice($all, ($page - 1) * $perPage, $perPage);

// Which results are already in the shortlist? (matched by school_key)
$saved = [];
foreach (db()->query('SELECT id, school_key FROM schools') as $row) {
    $saved[$row['school_key']] = (int) $row['id'];
}
foreach ($results as &$s) {
    $s['saved_id'] = $saved[$s['school_key']] ?? null;
}
unset($s);

send(200, [
    'query' => $q,
    'total' => $total,
    'page' => $page,
    'pages' => max(1, (int) ceil($total / $perPage)),
    'results' => $results,
]);