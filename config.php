<?php
// config.php - settings in one place. XAMPP's MySQL user is "root" with no password.
define('DB_HOST', '127.0.0.1');
define('DB_PORT', '3307'); // change to match your XAMPP MySQL port (the default is 3306)
define('DB_NAME', 'shortlist_ph');
define('DB_USER', 'root');
define('DB_PASS', '');

// Third-party API (from the Postman collection: Universities -> University Search)
define('UNI_API', 'http://universities.hipolabs.com/search');
define('API_TIMEOUT', 10); // seconds before we give up (504)
