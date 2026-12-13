const express = require('express');
const session = require('express-session');
const db = require('./db');
const app = express();

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: 'kursovaya-secret-key',
    resave: false,
    saveUninitialized: true
}));

const ADMIN_LOGIN = 'admin';
const ADMIN_PASSWORD = '12345';

// Главная страница
app.get('/', (req, res) => {
    const sql = `
        SELECT b.*, 
               COALESCE(ROUND(AVG(r.score), 1), 0) as avg_rating,
               GROUP_CONCAT(DISTINCT a.name) as authors,
               GROUP_CONCAT(DISTINCT g.name) as genres
        FROM books b
        LEFT JOIN book_authors ba ON b.id = ba.book_id
        LEFT JOIN authors a ON ba.author_id = a.id
        LEFT JOIN book_genres bg ON b.id = bg.book_id
        LEFT JOIN genres g ON bg.genre_id = g.id
        LEFT JOIN ratings r ON b.id = r.book_id
        GROUP BY b.id
        ORDER BY b.id
    `;
    db.all(sql, [], (err, rows) => {
        if (err) return res.send('Ошибка БД: ' + err.message);
        res.render('index', { books: rows, isAdmin: req.session.isAdmin || false });
    });
});

// Страница книги
app.get('/book/:id', (req, res) => {
    const bookId = req.params.id;
    db.get('SELECT * FROM books WHERE id = ?', [bookId], (err, book) => {
        if (err || !book) return res.send('Книга не найдена');
        db.all(`SELECT a.id, a.name FROM authors a 
                JOIN book_authors ba ON a.id = ba.author_id 
                WHERE ba.book_id = ?`, [bookId], (err2, authors) => {
            db.all(`SELECT g.name FROM genres g 
                    JOIN book_genres bg ON g.id = bg.genre_id 
                    WHERE bg.book_id = ?`, [bookId], (err3, genres) => {
                res.render('book', {
                    book,
                    authors,
                    genres: genres.map(g => g.name).join(', ') || 'Не указан',
                    isAdmin: req.session.isAdmin || false
                });
            });
        });
    });
});

// Страница автора
app.get('/author/:id', (req, res) => {
    const authorId = req.params.id;
    db.get('SELECT * FROM authors WHERE id = ?', [authorId], (err, author) => {
        if (err || !author) return res.send('Автор не найден');
        const sql = `
            SELECT b.*, 
                   COALESCE(ROUND(AVG(r.score), 1), 0) as avg_rating,
                   GROUP_CONCAT(DISTINCT g.name) as genres
            FROM books b
            JOIN book_authors ba ON b.id = ba.book_id
            LEFT JOIN book_genres bg ON b.id = bg.book_id
            LEFT JOIN genres g ON bg.genre_id = g.id
            LEFT JOIN ratings r ON b.id = r.book_id
            WHERE ba.author_id = ?
            GROUP BY b.id
            ORDER BY b.year
        `;
        db.all(sql, [authorId], (err2, books) => {
            if (err2) return res.send('Ошибка БД: ' + err2.message);
            res.render('author', {
                author,
                books,
                isAdmin: req.session.isAdmin || false
            });
        });
    });
});

// Оценка книги
app.post('/rate/:id', (req, res) => {
    const bookId = req.params.id;
    const score = parseInt(req.body.score);
    if (isNaN(score) || score < 1 || score > 10) {
        return res.send('Оценка должна быть от 1 до 10');
    }
    db.run('INSERT INTO ratings (book_id, score) VALUES (?, ?)', [bookId, score], (err) => {
        if (err) return res.send('Ошибка при сохранении оценки');
        db.run(`UPDATE books SET average_rating = 
                (SELECT COALESCE(ROUND(AVG(score), 1), 0) FROM ratings WHERE book_id = ?) 
                WHERE id = ?`, [bookId, bookId], () => {
            res.redirect('/book/' + bookId);
        });
    });
});

// Вход в админку
app.get('/login', (req, res) => {
    res.render('login', { error: null });
});

app.post('/login', (req, res) => {
    const { login, password } = req.body;
    if (login === ADMIN_LOGIN && password === ADMIN_PASSWORD) {
        req.session.isAdmin = true;
        res.redirect('/admin');
    } else {
        res.render('login', { error: 'Неверный логин или пароль' });
    }
});

// Выход из админки
app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

// Админ панель
app.get('/admin', (req, res) => {
    if (!req.session.isAdmin) return res.redirect('/login');
    db.all('SELECT * FROM books ORDER BY id DESC', [], (err, books) => {
        db.all('SELECT * FROM genres ORDER BY name', [], (err2, genres) => {
            res.render('admin', { books, genres, isAdmin: true });
        });
    });
});

// Добавление книги
app.post('/admin/add', (req, res) => {
    if (!req.session.isAdmin) return res.send('Доступ запрещён');
    const { title, year, description, author } = req.body;
    let genreIds = req.body.genres || [];
    if (!Array.isArray(genreIds)) genreIds = [genreIds];

    if (!title || !author) return res.send('Название и автор обязательны');

    db.run('INSERT INTO books (title, year, description) VALUES (?, ?, ?)',
        [title, year || null, description || ''], function(err) {
        if (err) return res.send('Ошибка добавления книги: ' + err.message);
        const bookId = this.lastID;

        db.get('SELECT id FROM authors WHERE name = ?', [author], (err2, row) => {
            const linkAuthor = (authorId) => {
                db.run('INSERT INTO book_authors (book_id, author_id) VALUES (?, ?)', [bookId, authorId]);
                genreIds.forEach(gid => {
                    db.run('INSERT INTO book_genres (book_id, genre_id) VALUES (?, ?)', [bookId, gid]);
                });
                res.redirect('/admin');
            };
            if (row) {
                linkAuthor(row.id);
            } else {
                db.run('INSERT INTO authors (name) VALUES (?)', [author], function(err3) {
                    linkAuthor(this.lastID);
                });
            }
        });
    });
});

// Добавление жанра
app.post('/admin/add-genre', (req, res) => {
    if (!req.session.isAdmin) return res.send('Доступ запрещён');
    const { name } = req.body;
    if (!name || !name.trim()) return res.send('Название жанра обязательно');
    db.run('INSERT OR IGNORE INTO genres (name) VALUES (?)', [name.trim()], (err) => {
        if (err) return res.send('Ошибка добавления жанра: ' + err.message);
        res.redirect('/admin');
    });
});

app.listen(3000, () => {
    console.log('Сервер запущен: http://localhost:3000');
});