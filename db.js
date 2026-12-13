const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');

// Создаём таблицы при старте
db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS authors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS books (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        year INTEGER,
        description TEXT,
        average_rating REAL DEFAULT 0
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS book_authors (
        book_id INTEGER,
        author_id INTEGER,
        PRIMARY KEY (book_id, author_id),
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
        FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE CASCADE
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS ratings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        book_id INTEGER,
        score INTEGER CHECK (score >= 1 AND score <= 10),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
    )`);

    // Таблица жанров
    db.run(`CREATE TABLE IF NOT EXISTS genres (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE
    )`);

    // Связь книг и жанров (многие ко многим)
    db.run(`CREATE TABLE IF NOT EXISTS book_genres (
        book_id INTEGER,
        genre_id INTEGER,
        PRIMARY KEY (book_id, genre_id),
        FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
        FOREIGN KEY (genre_id) REFERENCES genres(id) ON DELETE CASCADE
    )`);

    // Тестовые данные (добавятся только если таблица authors пуста)
    db.get('SELECT COUNT(*) as count FROM authors', (err, row) => {
        if (row.count === 0) {
            db.run(`INSERT INTO authors (name) VALUES ('Дж. Р. Р. Толкин'), ('Джордж Оруэлл')`);
            db.run(`INSERT INTO books (title, year, description) VALUES 
                ('Властелин колец', 1954, 'Эпическая сага о Средиземье'),
                ('1984', 1949, 'Антиутопия о тоталитарном будущем')`);
            db.run(`INSERT INTO book_authors (book_id, author_id) VALUES (1, 1), (2, 2)`);
            db.run(`INSERT INTO genres (name) VALUES ('Фэнтези'), ('Антиутопия'), ('Классика')`);
            // Привязка жанров к книгам: Властелин колец — Фэнтези, 1984 — Антиутопия
            db.run(`INSERT INTO book_genres (book_id, genre_id) VALUES (1, 1), (2, 2)`);
        }
    });

});

module.exports = db;