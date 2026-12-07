import io, os, sys, tempfile
sys.path.insert(0,os.path.dirname(os.path.dirname(__file__)))
tmp=tempfile.TemporaryDirectory(); os.environ['PITER_DATA_DIR']=tmp.name
from server import app, db, init_db, now
from werkzeug.security import generate_password_hash
from PIL import Image
init_db();app.config['TESTING']=True
with app.app_context():
 db().execute('INSERT INTO users(username,password_hash,role,created) VALUES(?,?,?,?)',('manager',generate_password_hash('strong-test-pass'),'admin',now()));db().commit()

def post(client,path,payload,csrf=None):return client.post(path,json=payload,headers={'X-CSRF-Token':csrf} if csrf else {})
def auth(client,user='buyer',password='my-strong-password'):
 r=post(client,'/api/register',{'username':user,'password':password});assert r.status_code==200;return r.json['csrf']
def form_listing(platform='telegram',kind='channel'):
 return dict(title='کانال برای فروش',platform=platform,kind=kind,members=2000,price=1234000,contact_platform='soroush',contact_id='@seller_id',description='توضیحات')
def test_auth_and_security():
 c=app.test_client(); csrf=auth(c)
 assert post(app.test_client(),'/api/register',{'username':'BUYER','password':'my-strong-password'}).status_code==409
 with app.app_context():
  row=db().execute('SELECT password_hash FROM users WHERE username=?',('buyer',)).fetchone();assert row['password_hash']!='my-strong-password' and row['password_hash'].startswith('scrypt:')
 assert post(c,'/api/listings',form_listing()).status_code==403
 assert post(c,'/api/logout',{},csrf).status_code==200
 assert c.get('/api/mine').status_code==401
 assert post(c,'/api/login',{'username':'buyer','password':'my-strong-password'}).status_code==200
 assert app.test_client().get('/api/admin/overview').status_code==403

def test_listing_moderation_ownership_filters_reports():
 c=app.test_client();csrf=auth(c,'seller')
 ids=[]
 for p,k in zip(['telegram','rubika','soroush'],['channel','group','account']):
  r=post(c,'/api/listings',form_listing(p,k),csrf);assert r.status_code==201 and r.json['status']=='pending';ids.append(r.json['id'])
 assert len(c.get('/api/mine').json['listings'])==3
 assert c.get('/api/listings?platform=telegram').json['listings']==[]
 attacker=app.test_client();a=auth(attacker,'attacker')
 assert attacker.delete('/api/listings/'+str(ids[0]),json={},headers={'X-CSRF-Token':a}).status_code==404
 assert attacker.put('/api/listings/'+str(ids[0]),json=form_listing(),headers={'X-CSRF-Token':a}).status_code==404
 admin=app.test_client();a=post(admin,'/api/login',{'username':'manager','password':'strong-test-pass'}).json['csrf']
 for id in ids: assert admin.patch('/api/admin/listings/'+str(id),json={'status':'published'},headers={'X-CSRF-Token':a}).status_code==200
 assert len(c.get('/api/listings?platform=telegram&kind=channel&min_price=1000000&max_price=2000000&min_members=1000&q=فروش').json['listings'])==1
 assert len(c.get('/api/listings?platform=telegram&min_price=2000000').json['listings'])==0
 assert post(attacker,'/api/listings/'+str(ids[0])+'/report',{'reason':'اطلاعات مشکوک'},attacker.get('/api/session').json['csrf']).status_code==200
 assert len(admin.get('/api/admin/overview').json['reports'])==1
 update=form_listing();update['title']='عنوان ویرایش شده';assert c.put('/api/listings/'+str(ids[0]),json=update,headers={'X-CSRF-Token':csrf}).json['status']=='pending'
 assert c.delete('/api/listings/'+str(ids[1]),json={},headers={'X-CSRF-Token':csrf}).status_code==200

def test_admin_banners_and_block():
 admin=app.test_client();csrf=post(admin,'/api/login',{'username':'manager','password':'strong-test-pass'}).json['csrf']
 im=Image.new('RGB',(50,20),'green'); buf=io.BytesIO();im.save(buf,'PNG');buf.seek(0)
 r=admin.post('/api/admin/banners',data={'title':'بنر','platform':'telegram','url':'https://example.com','starts':'2020-01-01','ends':'2099-12-31','active':'1','image':(buf,'image.png')},headers={'X-CSRF-Token':csrf},content_type='multipart/form-data');assert r.status_code==200
 data=admin.get('/api/banners?platform=telegram').json['banners'];assert len(data)==1
 assert admin.get('/uploads/'+data[0]['image']).status_code==200
 overview=admin.get('/api/admin/overview').json;bid=overview['banners'][0]['id']
 assert admin.delete('/api/admin/banners/'+str(bid),json={},headers={'X-CSRF-Token':csrf}).status_code==200
 c=app.test_client();auth(c,'blockeduser');uid=c.get('/api/session').json['user']['id']
 assert admin.patch('/api/admin/users/'+str(uid),json={'blocked':True},headers={'X-CSRF-Token':csrf}).status_code==200
 assert c.get('/api/mine').status_code==401
 assert admin.patch('/api/admin/users/'+str(uid),json={'blocked':False},headers={'X-CSRF-Token':csrf}).status_code==200
