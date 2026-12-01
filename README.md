# Shortlist PH

ITE 109 Final Project: a college shortlist for Philippine schools.
Search colleges with the Hipo Labs University API (Postman Public REST APIs collection),
save them in MySQL, and track status, course, deadline, priority and notes.

## Stack

PHP 8 + MySQL/MariaDB (XAMPP), plain HTML/CSS/JavaScript, Postman.

## Run

1. Copy this folder to `C:\xampp\htdocs\shortlist-ph`
2. Start Apache and MySQL in XAMPP
3. In phpMyAdmin, open the SQL tab and run `database.sql`
4. In `config.php`, set `DB_PORT` to your XAMPP MySQL port (usually 3306)
5. Open http://localhost/shortlist-ph/

## API

- Third-party (GET only): `http://universities.hipolabs.com/search?name={q}&country=Philippines`
- Ours: `api/search.php` (GET), `api/schools.php` (GET, POST, PUT, PATCH, DELETE), `api/refresh.php` (POST)
- Postman collection: `postman/ShortlistPH.postman_collection.json`
