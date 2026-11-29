import sqlite3
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)
DB_NAME = "vault.db"

def init_db():
    conn = sqlite3.connect(DB_NAME)
    c = conn.cursor()
    c.execute('''CREATE TABLE IF NOT EXISTS notes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT,
                    content TEXT,
                    subject TEXT DEFAULT 'General Notes',
                    pinned INTEGER DEFAULT 0,
                    trashed INTEGER DEFAULT 0
                )''')
    c.execute('''CREATE TABLE IF NOT EXISTS settings (
                    id INTEGER PRIMARY KEY,
                    name TEXT,
                    email TEXT,
                    passcode TEXT
                )''')
    c.execute("SELECT COUNT(*) FROM settings")
    if c.fetchone()[0] == 0:
        c.execute("INSERT INTO settings (id, name, email, passcode) VALUES (1, 'CHANDAN MAITY', 'chandan.maity@university.edu', '1234')")
    conn.commit()
    conn.close()

init_db()

def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

@app.route('/')
def home():
    conn = get_db_connection()
    profile = conn.execute("SELECT name, email FROM settings WHERE id = 1").fetchone()
    conn.close()
    return render_template('index.html', profile=profile)

@app.route('/api/unlock', methods=['POST'])
def unlock():
    code = request.json.get('passcode')
    conn = get_db_connection()
    user = conn.execute("SELECT passcode FROM settings WHERE id = 1").fetchone()
    conn.close()
    if user and user['passcode'] == code:
        return jsonify({"status": "unlocked"})
    return jsonify({"status": "error", "message": "Invalid passcode"}), 401

@app.route('/api/passcode', methods=['POST'])
def update_passcode():
    data = request.json
    conn = get_db_connection()
    user = conn.execute("SELECT passcode FROM settings WHERE id = 1").fetchone()
    if user['passcode'] != data.get('current'):
        conn.close()
        return jsonify({"status": "error", "message": "Incorrect current passcode"}), 400
    conn.execute("UPDATE settings SET passcode = ? WHERE id = 1", (data.get('new'),))
    conn.commit()
    conn.close()
    return jsonify({"status": "success"})

@app.route('/api/profile', methods=['POST'])
def update_profile():
    data = request.json
    conn = get_db_connection()
    conn.execute("UPDATE settings SET name = ?, email = ? WHERE id = 1", (data['name'], data['email']))
    conn.commit()
    conn.close()
    return jsonify({"status": "success"})

@app.route('/api/notes', methods=['GET', 'POST'])
def handle_notes():
    conn = get_db_connection()
    if request.method == 'POST':
        data = request.json
        note_id = data.get('id')
        if note_id:
            conn.execute("UPDATE notes SET title=?, content=?, subject=? WHERE id=?",
                         (data['title'], data['content'], data.get('subject', 'General Notes'), note_id))
        else:
            cur = conn.execute("INSERT INTO notes (title, content, subject) VALUES (?, ?, ?)",
                               (data['title'], data['content'], data.get('subject', 'General Notes')))
            note_id = cur.lastrowid
        conn.commit()
        notes = conn.execute("SELECT * FROM notes ORDER BY pinned DESC, id DESC").fetchall()
        conn.close()
        return jsonify({"id": note_id, "notes": [dict(row) for row in notes]})
    
    notes = conn.execute("SELECT * FROM notes ORDER BY pinned DESC, id DESC").fetchall()
    conn.close()
    return jsonify([dict(row) for row in notes])

@app.route('/api/notes/<int:note_id>/action', methods=['POST'])
def note_action(note_id):
    action = request.json.get('action')
    conn = get_db_connection()
    if action == 'pin':
        conn.execute("UPDATE notes SET pinned = 1 - pinned WHERE id = ?", (note_id,))
    elif action == 'trash':
        conn.execute("UPDATE notes SET trashed = 1 WHERE id = ?", (note_id,))
    elif action == 'restore':
        conn.execute("UPDATE notes SET trashed = 0 WHERE id = ?", (note_id,))
    elif action == 'delete_permanent':
        conn.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    conn.commit()
    conn.close()
    return jsonify({"status": "success"})

@app.route('/api/export', methods=['GET'])
def export_data():
    conn = get_db_connection()
    notes = conn.execute("SELECT title, content, subject, pinned, trashed FROM notes").fetchall()
    conn.close()
    return jsonify({"notes": [dict(row) for row in notes]})

@app.route('/api/restore', methods=['POST'])
def restore_data():
    notes = request.json.get('notes', [])
    conn = get_db_connection()
    for n in notes:
        conn.execute("INSERT INTO notes (title, content, subject, pinned, trashed) VALUES (?, ?, ?, ?, ?)",
                     (n.get('title'), n.get('content'), n.get('subject', 'General Notes'), n.get('pinned', 0), n.get('trashed', 0)))
    conn.commit()
    conn.close()
    return jsonify({"status": "restored"})

if __name__ == '__main__':
    app.run(debug=True)
