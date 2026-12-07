"""Create the first administrator interactively, without credentials in source or shell history."""
import getpass, re
from werkzeug.security import generate_password_hash
from server import app, db, init_db, now

def main():
    init_db()
    with app.app_context():
        if db().execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
            print('An administrator already exists; refusing to create another.'); return
        username=input('Admin username (3–30 ASCII letters, numbers, underscore): ').strip()
        password=getpass.getpass('Admin password (at least 10 characters): ')
        if not re.fullmatch(r'[A-Za-z0-9_]{3,30}',username) or not 10<=len(password)<=128:
            print('Invalid username or password length.'); return
        if password != getpass.getpass('Confirm password: '): print('Passwords do not match.'); return
        try:
            db().execute('INSERT INTO users(username,password_hash,role,created) VALUES(?,?,?,?)',(username,generate_password_hash(password,method='scrypt'),'admin',now()));db().commit()
        except Exception:
            print('Could not create administrator (username may already exist).'); return
        print('Administrator created.')
if __name__=='__main__': main()
