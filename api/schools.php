<?php
/**
 * Our own REST API for the shortlist (stored in MySQL).
 *   GET    api/schools.php                 list (optional ?status=Applied)
 *   GET    api/schools.php?id=1            one school
 *   POST   api/schools.php                 add {name, domain, status, course, deadline, priority, notes}
 *   PUT    api/schools.php?id=1            replace ALL personal fields
 *   PATCH  api/schools.php?id=1            change only the personal fields sent
 *   DELETE api/schools.php?id=1            remove
 */
require __DIR__ . '/../includes/common.php';

$method = $_SERVER['REQUEST_METHOD'];
$id = id_param();

switch ($method) {

    case 'GET':
        if ($id) send(200, find_school($id));

        $status = $_GET['status'] ?? '';
        if ($status !== '' && !in_array($status, STATUSES, true)) {
            send(400, ['error' => 'status must be Interested, Applied or Accepted.']);
        }
        if ($status !== '') {
            $stmt = db()->prepare('SELECT * FROM schools WHERE status = ? ORDER BY priority DESC, name');
            $stmt->execute([$status]);
        } else {
            $stmt = db()->query('SELECT * FROM schools ORDER BY priority DESC, name');
        }
        $schools = array_map('clean', $stmt->fetchAll());

        // Counts for the filter tabs and the Home page
        $counts = ['All' => 0, 'Interested' => 0, 'Applied' => 0, 'Accepted' => 0];
        foreach (db()->query('SELECT status, COUNT(*) AS n FROM schools GROUP BY status') as $row) {
            $counts[$row['status']] = (int) $row['n'];
            $counts['All'] += (int) $row['n'];
        }
        send(200, ['count' => count($schools), 'counts' => $counts, 'schools' => $schools]);

    case 'POST':
        if ($id) send(405, ['error' => 'To add a school, POST to api/schools.php without ?id.']);
        $in = body();
        $name = is_string($in['name'] ?? null) ? trim($in['name']) : '';
        $domain = is_string($in['domain'] ?? null) ? strtolower(trim($in['domain'])) : '';

        $personal = array_intersect_key($in, array_flip(PERSONAL_FIELDS));
        [$values, $errors] = validate_personal($personal, false);
        if ($name === '') $errors['name'] = 'name is required (copy it from the search results).';
        if ($errors) send(400, ['error' => 'Please fix the highlighted fields.', 'fields' => $errors]);

        // Never trust the client's copy: ask the University API again and find the exact school.
        $match = null;
        foreach (uni_search($name) as $s) {
            $sameName = strcasecmp($s['name'], $name) === 0;
            $sameDomain = $domain === '' || $s['domain'] === $domain || $s['school_key'] === $domain;
            if ($sameName && $sameDomain) { $match = $s; break; }
        }
        if (!$match) send(404, ['error' => "No school named \"$name\" was found in the Philippines in the university API."]);

        // Duplicate check by the unique key
        $stmt = db()->prepare('SELECT id FROM schools WHERE school_key = ?');
        $stmt->execute([$match['school_key']]);
        if ($existing = $stmt->fetchColumn()) {
            send(409, ['error' => "\"{$match['name']}\" is already in your shortlist.", 'id' => (int) $existing]);
        }

        try {
            $stmt = db()->prepare('INSERT INTO schools
                (school_key, name, country, domain, display_domain, website, region, status, course, deadline, priority, notes, last_synced_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())');
            $stmt->execute([
                $match['school_key'], $match['name'], $match['country'], $match['domain'], $match['display_domain'],
                $match['website'], $match['region'], $values['status'], $values['course'], $values['deadline'],
                $values['priority'], $values['notes'],
            ]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') send(409, ['error' => "\"{$match['name']}\" is already in your shortlist."]);
            throw $e;
        }
        $school = find_school((int) db()->lastInsertId());
        send(201, ['message' => "Added \"{$school['name']}\" to your shortlist.", 'school' => $school]);

    case 'PUT':
    case 'PATCH':
        if (!$id) send(400, ['error' => 'Add ?id= with the school id, e.g. api/schools.php?id=1']);
        $row = find_school($id);
        $in = body();

        // School details come from the API and are read-only here.
        $blocked = array_diff(array_keys($in), PERSONAL_FIELDS);
        if ($blocked) {
            send(400, [
                'error' => 'Only status, course, deadline, priority and notes can be changed. School details come from the university API (use Refresh).',
                'fields' => array_fill_keys(array_values($blocked), 'This field is read-only.'),
            ]);
        }
        if ($method === 'PATCH' && !$in) send(400, ['error' => 'Send at least one field to change.']);

        [$values, $errors] = validate_personal($in, $method === 'PATCH');
        if ($errors) send(400, ['error' => 'Please fix the highlighted fields.', 'fields' => $errors]);

        // Column names come from our own list (PERSONAL_FIELDS), never from the user, so this is safe.
        $sets = implode(', ', array_map(fn($col) => "$col = ?", array_keys($values)));
        $stmt = db()->prepare("UPDATE schools SET $sets WHERE id = ?");
        $stmt->execute([...array_values($values), $id]);

        send(200, ['message' => "Saved your changes to \"{$row['name']}\".", 'school' => find_school($id)]);

    case 'DELETE':
        if (!$id) send(400, ['error' => 'Add ?id= with the school id.']);
        $row = find_school($id);
        db()->prepare('DELETE FROM schools WHERE id = ?')->execute([$id]);
        send(200, ['message' => "Removed \"{$row['name']}\" from your shortlist.", 'school' => $row]);

    default:
        header('Allow: GET, POST, PUT, PATCH, DELETE');
        send(405, ['error' => "Method $method is not allowed here."]);
}