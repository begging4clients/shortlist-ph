<?php
/**
 * POST api/refresh.php?id=1
 * Re-downloads one saved school from the University API (no get-by-id endpoint exists,
 * so we search by the saved name and match the saved school_key).
 */
require __DIR__ . '/../includes/common.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    send(405, ['error' => 'Use POST to refresh a school.']);
}
$id = id_param();
if (!$id) send(400, ['error' => 'Add ?id= with the school id.']);
$row = find_school($id);

$match = null;
foreach (uni_search($row['name']) as $s) {
    if ($s['school_key'] === $row['school_key']) { $match = $s; break; }
}
if (!$match) {
    send(404, ['error' => "\"{$row['name']}\" was not found in the university API anymore. Your saved details were kept."]);
}

$stmt = db()->prepare('UPDATE schools SET name = ?, domain = ?, display_domain = ?, website = ?, region = ?, last_synced_at = NOW() WHERE id = ?');
$stmt->execute([$match['name'], $match['domain'], $match['display_domain'], $match['website'], $match['region'], $id]);

send(200, ['message' => "Refreshed \"{$match['name']}\" from the university API.", 'school' => find_school($id)]);