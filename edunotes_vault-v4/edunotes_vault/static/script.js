let allNotes = [];
let currentView = 'all';
let currentSubject = 'All';
let autoSaveTimer = null;

// --- Passcode Lock Screen ---
async function unlockVault() {
    const passcode = document.getElementById('unlock-passcode').value;
    const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode })
    });

    if (res.ok) {
        document.getElementById('lock-screen').style.display = 'none';
        document.getElementById('unlock-passcode').value = '';
        document.getElementById('lock-error').innerText = '';
        loadNotes();
    } else {
        document.getElementById('lock-error').innerText = "Incorrect Passcode! (Default: 1234)";
    }
}

function lockVault() {
    document.getElementById('lock-screen').style.display = 'flex';
}

async function changePasscode() {
    const current = document.getElementById('curr-pass').value;
    const newPass = document.getElementById('new-pass').value;

    const res = await fetch('/api/passcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current, new: newPass })
    });

    if (res.ok) {
        alert("Passcode updated successfully!");
        toggleModal('passcode-modal');
    } else {
        alert("Current passcode is incorrect!");
    }
}

// --- Load & Render Notes ---
async function loadNotes() {
    const res = await fetch('/api/notes');
    allNotes = await res.json();
    updateCounts();
    renderNotesList();
}

function updateCounts() {
    const activeNotes = allNotes.filter(n => n.trashed === 0);
    const pinnedNotes = activeNotes.filter(n => n.pinned === 1);
    const trashedNotes = allNotes.filter(n => n.trashed === 1);

    document.getElementById('all-count').innerText = activeNotes.length;
    document.getElementById('pin-count').innerText = pinnedNotes.length;
    document.getElementById('trash-count').innerText = trashedNotes.length;
}

function renderNotesList() {
    const container = document.getElementById('notes-list');
    const query = document.getElementById('search-input').value.toLowerCase();
    container.innerHTML = '';

    let filtered = allNotes;
    if (currentView === 'all') filtered = allNotes.filter(n => n.trashed === 0);
    else if (currentView === 'pinned') filtered = allNotes.filter(n => n.trashed === 0 && n.pinned === 1);
    else if (currentView === 'trash') filtered = allNotes.filter(n => n.trashed === 1);

    if (currentSubject !== 'All') {
        filtered = filtered.filter(n => n.subject === currentSubject);
    }

    if (query) {
        filtered = filtered.filter(n => 
            n.title.toLowerCase().includes(query) || 
            stripHtml(n.content).toLowerCase().includes(query)
        );
    }

    filtered.forEach(note => {
        const div = document.createElement('div');
        div.className = 'note-card';
        div.innerHTML = `
            <h4>${note.pinned ? '📌 ' : ''}${note.title}</h4>
            <p>${stripHtml(note.content) || 'Empty note...'}</p>
        `;
        div.onclick = () => openNote(note);
        container.appendChild(div);
    });
}

function stripHtml(html) {
    const tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || "";
}

function openNote(note) {
    document.getElementById('current-note-id').value = note.id;
    document.getElementById('note-title').value = note.title;
    document.getElementById('note-content').innerHTML = note.content;
    document.getElementById('save-status').innerText = '';
    updateStats();
    showEditorMobile();
}

function createNewNote() {
    document.getElementById('current-note-id').value = '';
    document.getElementById('note-title').value = '';
    document.getElementById('note-content').innerHTML = '';
    document.getElementById('save-status').innerText = '';
    updateStats();
    showEditorMobile();
}

// --- Rich Text Formatting ---
function formatDoc(cmd, value = null) {
    document.execCommand(cmd, false, value);
    document.getElementById('note-content').focus();
    handleEditorInput();
}

function highlightText() {
    document.execCommand('hiliteColor', false, '#fef08a');
    document.getElementById('note-content').focus();
    handleEditorInput();
}

// --- Save, Auto-Save, Pin, Delete ---
function handleEditorInput() {
    updateStats();
    triggerAutoSave();
}

function triggerAutoSave() {
    document.getElementById('save-status').innerText = 'Saving...';
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
        saveNote(false);
    }, 1500);
}

async function saveNote(showAlert = true) {
    const id = document.getElementById('current-note-id').value;
    const title = document.getElementById('note-title').value || "Untitled Note";
    const content = document.getElementById('note-content').innerHTML;
    const plainText = stripHtml(content).trim();
    const subject = currentSubject === 'All' ? 'General Notes' : currentSubject;

    if (!plainText && !document.getElementById('note-title').value.trim()) {
        if (showAlert) alert("Please write something first!");
        document.getElementById('save-status').innerText = '';
        return;
    }

    const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: id ? parseInt(id) : null, title, content, subject })
    });

    const data = await res.json();
    if (!id && data.id) {
        document.getElementById('current-note-id').value = data.id;
    }
    allNotes = data.notes;
    updateCounts();
    renderNotesList();
    document.getElementById('save-status').innerText = 'Saved ✓';
    if (showAlert) alert("Note saved to SQLite database!");
}

async function pinCurrentNote() {
    const id = document.getElementById('current-note-id').value;
    if (!id) return alert("Please select or save a note first!");
    await fetch(`/api/notes/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pin' })
    });
    loadNotes();
}

async function deleteCurrentNote() {
    const id = document.getElementById('current-note-id').value;
    if (!id) return alert("Please select a note first!");
    const action = currentView === 'trash' ? 'delete_permanent' : 'trash';
    await fetch(`/api/notes/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
    });
    createNewNote();
    loadNotes();
}

// --- Export, Download TXT & Restore ---
async function exportNotes() {
    const res = await fetch('/api/export');
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'edunotes_backup.json';
    a.click();
}

function downloadTxt() {
    const title = document.getElementById('note-title').value || 'note';
    const text = stripHtml(document.getElementById('note-content').innerHTML);
    const blob = new Blob([`${title}\n\n${text}`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.txt`;
    a.click();
}

function restoreNotes(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function(e) {
        const json = JSON.parse(e.target.result);
        await fetch('/api/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(json)
        });
        alert("Backup restored successfully!");
        loadNotes();
    };
    reader.readAsText(file);
}

// --- Filters, Mobile Navigation & Utilities ---
function filterView(view, el) {
    currentView = view;
    document.querySelectorAll('.views li').forEach(li => li.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('current-view-title').innerText = el.innerText.replace(/[0-9]/g, '').trim();
    renderNotesList();
    if (window.innerWidth <= 768) toggleSidebar();
}

function filterSubject(sub, el) {
    currentSubject = sub;
    document.querySelectorAll('.subjects li').forEach(li => li.classList.remove('active-sub'));
    el.classList.add('active-sub');
    renderNotesList();
    if (window.innerWidth <= 768) toggleSidebar();
}

function addSubject() {
    const sub = prompt("Enter new Subject name:");
    if (sub) {
        const li = document.createElement('li');
        li.innerText = sub;
        li.onclick = () => filterSubject(sub, li);
        document.getElementById('subject-list').appendChild(li);
    }
}

function updateStats() {
    const text = stripHtml(document.getElementById('note-content').innerHTML).trim();
    const words = text ? text.split(/\s+/).length : 0;
    const chars = text.length;
    const readTime = Math.ceil(words / 200);
    document.getElementById('word-stats').innerText = `${words} words | ${chars} characters | ${readTime} min read`;
}

function copyNote() {
    const text = stripHtml(document.getElementById('note-content').innerHTML);
    navigator.clipboard.writeText(text);
    alert("Note copied to clipboard!");
}

function toggleTheme() { document.body.classList.toggle('dark-mode'); }
function toggleModal(id) { document.getElementById(id).classList.toggle('hidden'); }
function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); }

function showEditorMobile() {
    if (window.innerWidth <= 768) {
        document.getElementById('notes-list-panel').classList.add('hide-mobile');
        document.getElementById('main-editor').classList.remove('hide-mobile');
    }
}

function showNotesListMobile() {
    document.getElementById('notes-list-panel').classList.remove('hide-mobile');
    document.getElementById('main-editor').classList.add('hide-mobile');
}

async function saveProfile() {
    const name = document.getElementById('edit-name').value;
    const email = document.getElementById('edit-email').value;
    await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email })
    });
    document.getElementById('display-name').innerText = name;
    document.getElementById('display-email').innerText = email;
    toggleModal('profile-modal');
}
