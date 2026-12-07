"""PITER MARKET: local Flask/SQLite backend. See README before production use."""
import hashlib, io, os, re, secrets, sqlite3, time
from datetime import datetime, timezone
from functools import wraps
from urllib.parse import urlparse
from flask import Flask, jsonify, request, send_from_directory, g, abort
from werkzeug.security import generate_password_hash, check_password_hash
from PIL import Image
Image.MAX_IMAGE_PIXELS = 20_000_000

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.environ.get('PITER_DATA_DIR', os.path.join(ROOT, 'instance')))
os.makedirs(DATA, exist_ok=True)
UPLOADS = os.path.join(DATA, 'uploads'); os.makedirs(UPLOADS, exist_ok=True)
DB = os.path.join(DATA, 'market.sqlite3')
app = Flask(__name__, static_folder=None)
app.config['MAX_CONTENT_LENGTH'] = 3 * 1024 * 1024
SECURE = os.environ.get('PITER_SECURE_COOKIE') == '1'

def db():
    if 'db' not in g:
        g.db = sqlite3.connect(DB, timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.execute('PRAGMA foreign_keys=ON')
    return g.db
@app.teardown_appcontext
def close_db(error):
    if 'db' in g: g.db.close()

def init_db():
    with app.app_context():
        db().executescript('''
        CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', blocked INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, csrf TEXT NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS listings(id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, platform TEXT NOT NULL, kind TEXT NOT NULL, members INTEGER NOT NULL, price INTEGER NOT NULL, contact_platform TEXT NOT NULL, contact_id TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), reason TEXT NOT NULL, created TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS banners(id INTEGER PRIMARY KEY, title TEXT NOT NULL, platform TEXT NOT NULL, url TEXT NOT NULL, image TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS listings_public ON listings(platform,status,created);
        '''); db().commit()

def now(): return datetime.now(timezone.utc).isoformat()
def digest(token): return hashlib.sha256(token.encode()).hexdigest()
def reply_error(msg, code=400): return jsonify(error=msg), code
@app.before_request
def load_user():
    g.user = None; g.session = None
    if request.path.startswith('/api/'):
        token = request.cookies.get('piter_session', '')
        if token and len(token)<200:
            row = db().execute('SELECT s.csrf,s.expires,s.token_hash,u.id,u.username,u.role,u.blocked FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?', (digest(token),)).fetchone()
            if row and row['expires'] > int(time.time()) and not row['blocked']:
                g.user = row; g.session = row
        if request.method in ('POST','PUT','PATCH','DELETE'):
            origin = request.headers.get('Origin')
            if origin and origin.rstrip('/') != request.host_url.rstrip('/'):
                return reply_error('درخواست نامعتبر است.',403)
            if g.user and not secrets.compare_digest(request.headers.get('X-CSRF-Token',''), g.session['csrf']):
                return reply_error('نشست نامعتبر است؛ صفحه را تازه‌سازی کنید.',403)
            if not request.is_json and not request.path.startswith('/api/admin/banners'):
                return reply_error('درخواست نامعتبر است.',415)

@app.after_request
def headers(response):
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Referrer-Policy']='strict-origin-when-cross-origin'
    response.headers['X-Frame-Options']='DENY'
    if request.path.startswith('/api/'): response.headers['Cache-Control']='no-store'
    return response

def need_user(f):
    @wraps(f)
    def wrapped(*a,**kw):
        if not g.user: return reply_error('ابتدا وارد حساب شوید.',401)
        return f(*a,**kw)
    return wrapped

def need_admin(f):
    @wraps(f)
    def wrapped(*a,**kw):
        if not g.user or g.user['role']!='admin': return reply_error('دسترسی مجاز نیست.',403)
        return f(*a,**kw)
    return wrapped

def session_response(user):
    token = secrets.token_urlsafe(32); csrf = secrets.token_urlsafe(32)
    db().execute('INSERT INTO sessions VALUES(?,?,?,?)',(digest(token),user['id'],csrf,int(time.time())+86400*7));db().commit()
    r=jsonify(user={'id':user['id'],'username':user['username'],'role':user['role']},csrf=csrf)
    r.set_cookie('piter_session',token,httponly=True,secure=SECURE,samesite='Lax',max_age=86400*7,path='/')
    return r

# Local safety guard, per-process only. Production requires centralized rate limiting.
_attempts = {}
def limit_auth():
    key = request.remote_addr or 'unknown'; t=time.time()
    entries=[x for x in _attempts.get(key,[]) if x>t-600]
    if len(entries)>=15: return True
    entries.append(t);_attempts[key]=entries
    return False

@app.get('/api/session')
def get_session():
    if not g.user: return jsonify(user=None)
    return jsonify(user={k:g.user[k] for k in ('id','username','role')},csrf=g.session['csrf'])

@app.post('/api/register')
def register():
    if limit_auth(): return reply_error('تعداد تلاش‌ها زیاد است؛ بعداً تلاش کنید.',429)
    data=request.get_json(silent=True) or {}; username=data.get('username',''); password=data.get('password','')
    if not isinstance(username,str) or not re.fullmatch(r'[A-Za-z0-9_]{3,30}',username): return reply_error('نام کاربری باید ۳ تا ۳۰ حرف انگلیسی، عدد یا زیرخط باشد.')
    if not isinstance(password,str) or not 10<=len(password)<=128: return reply_error('رمز عبور باید بین ۱۰ تا ۱۲۸ کاراکتر باشد.')
    try:
        cur=db().execute('INSERT INTO users(username,password_hash,created) VALUES(?,?,?)',(username,generate_password_hash(password,method='scrypt'),now()));db().commit()
    except sqlite3.IntegrityError: return reply_error('این نام کاربری قبلاً ثبت شده است.',409)
    return session_response(db().execute('SELECT * FROM users WHERE id=?',(cur.lastrowid,)).fetchone())

@app.post('/api/login')
def login():
    if limit_auth(): return reply_error('تعداد تلاش‌ها زیاد است؛ بعداً تلاش کنید.',429)
    data=request.get_json(silent=True) or {}; username=data.get('username',''); password=data.get('password','')
    if not isinstance(username,str) or not isinstance(password,str) or len(username)>30 or len(password)>128: return reply_error('نام کاربری یا رمز عبور نادرست است.',401)
    user=db().execute('SELECT * FROM users WHERE username=?',(username,)).fetchone()
    if not user or user['blocked'] or not check_password_hash(user['password_hash'],password): return reply_error('نام کاربری یا رمز عبور نادرست است یا حساب مسدود است.',401)
    return session_response(user)

@app.post('/api/logout')
@need_user
def logout():
    db().execute('DELETE FROM sessions WHERE token_hash=?',(g.session['token_hash'],));db().commit()
    r=jsonify(ok=True);r.delete_cookie('piter_session',path='/');return r

PLATFORMS={'telegram','rubika','soroush'}; KINDS={'channel','group','account'}
def validate_listing(d):
    if not isinstance(d,dict): raise ValueError('اطلاعات نامعتبر است.')
    title=d.get('title',''); description=d.get('description',''); contact_id=d.get('contact_id','')
    if not isinstance(title,str) or not 3<=len(title.strip())<=100: raise ValueError('عنوان باید بین ۳ تا ۱۰۰ کاراکتر باشد.')
    if not isinstance(description,str) or len(description)>1500: raise ValueError('توضیحات حداکثر ۱۵۰۰ کاراکتر باشد.')
    if not isinstance(contact_id,str) or not re.fullmatch(r'@[A-Za-z0-9_]{3,32}',contact_id): raise ValueError('آیدی باید با @ شروع شود و فقط حروف انگلیسی، عدد یا زیرخط داشته باشد.')
    if d.get('platform') not in PLATFORMS or d.get('contact_platform') not in PLATFORMS or d.get('kind') not in KINDS: raise ValueError('پلتفرم یا نوع نامعتبر است.')
    for k in ('members','price'):
        if isinstance(d.get(k),bool) or not isinstance(d.get(k),int) or not 0<=d[k]<=100000000000000: raise ValueError('تعداد و قیمت باید عدد غیرمنفی و معتبر باشد.')
    return (title.strip(),d['platform'],d['kind'],d['members'],d['price'],d['contact_platform'],contact_id,description.strip())

def moderation(values):
    # Conservative rules, not AI or a guarantee. Ambiguous listings require review.
    text=(' '.join(map(str,values))).lower()
    if any(x in text for x in ('پورنوگرافی کودک','فروش مواد مخدر','child sexual abuse')): return 'rejected'
    if any(x in text for x in ('تضمین سود','قمار','شرط بندی','شرط‌بندی','فیک','هک','غیرقانونی')): return 'pending'
    return 'pending' # human review by default: keyword rules cannot verify legitimacy

def listing_dict(r): return dict(r)

@app.get('/api/listings')
def listings():
    platform=request.args.get('platform','telegram')
    if platform not in PLATFORMS:return reply_error('پلتفرم نامعتبر است.')
    q='SELECT id,title,platform,kind,members,price,contact_platform,contact_id,description,status,created FROM listings WHERE status="published" AND platform=?'; args=[platform]
    title=request.args.get('q','').strip()[:100]
    if title: q+=' AND title LIKE ? ESCAPE "\\"'; args.append('%'+title.replace('\\','\\\\').replace('%','\\%').replace('_','\\_')+'%')
    kind=request.args.get('kind','')
    if kind in KINDS:q+=' AND kind=?';args.append(kind)
    for key,col,op in [('min_price','price','>='),('max_price','price','<='),('min_members','members','>=')]:
        val=request.args.get(key,'')
        if val:
            if not val.isascii() or not val.isdigit() or len(val)>15:return reply_error('فیلتر عددی نامعتبر است.')
            q+=f' AND {col} {op} ?';args.append(int(val))
    order={'new':'created DESC,id DESC','old':'created ASC,id ASC','cheap':'price ASC,id DESC','expensive':'price DESC,id DESC'}.get(request.args.get('sort'),'created DESC,id DESC')
    return jsonify(listings=[dict(x) for x in db().execute(q+' ORDER BY '+order+' LIMIT 200',args)])

@app.get('/api/mine')
@need_user
def mine(): return jsonify(listings=[dict(x) for x in db().execute('SELECT * FROM listings WHERE owner_id=? ORDER BY id DESC',(g.user['id'],))])

@app.post('/api/listings')
@need_user
def create_listing():
    try: values=validate_listing(request.get_json(silent=True))
    except ValueError as e:return reply_error(str(e))
    status=moderation(values); timestamp=now()
    cur=db().execute('INSERT INTO listings(owner_id,title,platform,kind,members,price,contact_platform,contact_id,description,status,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(g.user['id'],*values,status,timestamp,timestamp)); db().commit()
    return jsonify(id=cur.lastrowid,status=status),201

@app.route('/api/listings/<int:id>',methods=['PUT','DELETE'])
@need_user
def edit_listing(id):
    row=db().execute('SELECT * FROM listings WHERE id=? AND owner_id=?',(id,g.user['id'])).fetchone()
    if not row:return reply_error('آگهی یافت نشد.',404)
    if request.method=='DELETE': db().execute('DELETE FROM listings WHERE id=?',(id,));db().commit();return jsonify(ok=True)
    try: values=validate_listing(request.get_json(silent=True))
    except ValueError as e:return reply_error(str(e))
    status=moderation(values)
    db().execute('UPDATE listings SET title=?,platform=?,kind=?,members=?,price=?,contact_platform=?,contact_id=?,description=?,status=?,updated=? WHERE id=?',(*values,status,now(),id));db().commit()
    return jsonify(status=status)

@app.post('/api/listings/<int:id>/report')
@need_user
def report(id):
    if not db().execute('SELECT id FROM listings WHERE id=? AND status="published"',(id,)).fetchone():return reply_error('آگهی یافت نشد.',404)
    reason=(request.get_json(silent=True) or {}).get('reason','')
    if not isinstance(reason,str) or not 3<=len(reason.strip())<=500:return reply_error('دلیل گزارش باید ۳ تا ۵۰۰ کاراکتر باشد.')
    db().execute('INSERT INTO reports(listing_id,user_id,reason,created) VALUES(?,?,?,?)',(id,g.user['id'],reason.strip(),now()));db().commit();return jsonify(ok=True)

@app.get('/api/banners')
def banners():
    platform=request.args.get('platform','')
    if platform not in PLATFORMS:return reply_error('پلتفرم نامعتبر است.')
    today=datetime.now(timezone.utc).date().isoformat()
    return jsonify(banners=[dict(x) for x in db().execute('SELECT id,title,url,image FROM banners WHERE platform=? AND active=1 AND starts<=? AND ends>=? ORDER BY id DESC',(platform,today,today))])

@app.get('/api/admin/overview')
@need_admin
def admin_overview():
    conn=db();return jsonify(users=[dict(x) for x in conn.execute('SELECT id,username,role,blocked,created FROM users ORDER BY id DESC')], listings=[dict(x) for x in conn.execute('SELECT l.*,u.username FROM listings l JOIN users u ON u.id=l.owner_id ORDER BY l.id DESC')], reports=[dict(x) for x in conn.execute('SELECT r.*,u.username FROM reports r JOIN users u ON u.id=r.user_id ORDER BY r.id DESC')],banners=[dict(x) for x in conn.execute('SELECT * FROM banners ORDER BY id DESC')])
@app.patch('/api/admin/users/<int:id>')
@need_admin
def admin_user(id):
    data=request.get_json(silent=True) or {}
    if id==g.user['id'] or not isinstance(data.get('blocked'),bool):return reply_error('درخواست نامعتبر است.')
    cur=db().execute('UPDATE users SET blocked=? WHERE id=? AND role="user"',(int(data['blocked']),id))
    if not cur.rowcount:return reply_error('کاربر یافت نشد.',404)
    if data['blocked']:db().execute('DELETE FROM sessions WHERE user_id=?',(id,))
    db().commit();return jsonify(ok=True)
@app.route('/api/admin/listings/<int:id>',methods=['PATCH','DELETE'])
@need_admin
def admin_listing(id):
    if request.method=='DELETE':cur=db().execute('DELETE FROM listings WHERE id=?',(id,))
    else:
        status=(request.get_json(silent=True) or {}).get('status')
        if status not in ('published','pending','rejected'):return reply_error('وضعیت نامعتبر است.')
        cur=db().execute('UPDATE listings SET status=?,updated=? WHERE id=?',(status,now(),id))
    db().commit()
    if not cur.rowcount:return reply_error('آگهی یافت نشد.',404)
    return jsonify(ok=True)

@app.route('/api/admin/banners', methods=['POST'])
@app.route('/api/admin/banners/<int:id>', methods=['POST','DELETE'])
@need_admin
def admin_banner(id=None):
    old=db().execute('SELECT * FROM banners WHERE id=?',(id,)).fetchone() if id else None
    if id and not old:return reply_error('تبلیغ یافت نشد.',404)
    if request.method=='DELETE':db().execute('DELETE FROM banners WHERE id=?',(id,));db().commit();return jsonify(ok=True)
    f=request.form;title=f.get('title','').strip(); platform=f.get('platform',''); url=f.get('url','').strip();starts=f.get('starts','');ends=f.get('ends','');active=f.get('active')=='1'
    parsed=urlparse(url)
    if not 1<=len(title)<=100 or platform not in PLATFORMS or parsed.scheme not in ('http','https') or not parsed.netloc or parsed.username or parsed.password:return reply_error('مشخصات تبلیغ معتبر نیست.')
    try:
        datetime.strptime(starts,'%Y-%m-%d');datetime.strptime(ends,'%Y-%m-%d')
        if ends<starts: raise ValueError()
    except ValueError:return reply_error('تاریخ تبلیغ معتبر نیست.')
    image=old['image'] if old else ''
    upload=request.files.get('image')
    if upload and upload.filename:
        try:
            im=Image.open(upload.stream);
            if im.format not in ('JPEG','PNG','WEBP'): raise ValueError('invalid image format')
            im.verify();upload.stream.seek(0); im=Image.open(upload.stream);im.thumbnail((1600,900));im=im.convert('RGB');image=secrets.token_hex(16)+'.jpg';im.save(os.path.join(UPLOADS,image),'JPEG',quality=85,optimize=True)
        except Exception:return reply_error('تصویر معتبر نیست.')
    if not image:return reply_error('تصویر بنر لازم است.')
    if id: db().execute('UPDATE banners SET title=?,platform=?,url=?,image=?,starts=?,ends=?,active=? WHERE id=?',(title,platform,url,image,starts,ends,int(active),id))
    else:db().execute('INSERT INTO banners(title,platform,url,image,starts,ends,active) VALUES(?,?,?,?,?,?,?)',(title,platform,url,image,starts,ends,int(active)))
    db().commit();return jsonify(ok=True)

@app.get('/uploads/<path:name>')
def uploaded(name):return send_from_directory(UPLOADS,name)
@app.get('/')
def homepage():return send_from_directory(ROOT,'index.html')
@app.get('/<path:name>')
def assets(name):
    if name not in {'index.html','styles.css','app.js','favicon.svg','rubika.svg','soroush.png'}: abort(404)
    return send_from_directory(ROOT,name)

if __name__=='__main__':
    init_db()
    app.run(host=os.environ.get('PITER_HOST','127.0.0.1'),port=int(os.environ.get('PORT','5000')),debug=False)
