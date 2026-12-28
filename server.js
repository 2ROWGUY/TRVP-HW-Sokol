import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

const db = new DatabaseSync(process.env.PORT_DB || 'port.sqlite')
db.exec(`
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS destinations(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS ferries(id TEXT PRIMARY KEY,name TEXT,parking INTEGER,cells INTEGER);
CREATE TABLE IF NOT EXISTS trips(id TEXT PRIMARY KEY,destination TEXT NOT NULL REFERENCES destinations(name),ferry TEXT NOT NULL REFERENCES ferries(id));
CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY,trip TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,name TEXT NOT NULL,kind TEXT NOT NULL,vehicle TEXT,places INTEGER NOT NULL);
INSERT OR IGNORE INTO destinations VALUES ('Балтийск'),('Усть-Луга'),('Кронштадт');
INSERT OR IGNORE INTO ferries VALUES ('F1','Волна',6,4),('F2','Ладога',12,8),('F3','Аврора',20,16);
`)
const sql = s => db.prepare(s)
const all = table => sql('SELECT * FROM '+table).all()
const get = (table,id) => sql('SELECT * FROM '+table+' WHERE id=?').get(id) || fail('Запись не найдена',404)
function fail(message,status=400){throw Object.assign(new Error(message),{status})}
function name(value){
  if(typeof value !== 'string' || !value.trim() || value.trim().length>80) fail('Введите от 1 до 80 символов')
  return value.trim()
}
function checkCapacity(trip){
  const ferry=get('ferries',trip.ferry)
  const used=sql("SELECT sum(places) parking, sum(kind='cargo') cells FROM items WHERE trip=?").get(trip.id)
  if(used.parking>ferry.parking) fail('На пароме недостаточно машиномест',409)
  if(used.cells>ferry.cells) fail('На пароме недостаточно ячеек для грузов',409)
}
function change(method,table,id,b){
  if(table==='destinations' && method==='POST' && !id){
    const value=name(b.name)
    if(all(table).some(d=>d.name.toLowerCase()===value.toLowerCase())) fail('Такой пункт уже есть',409)
    sql('INSERT INTO destinations VALUES (?)').run(value)
    return
  }
  if(!['trips','items'].includes(table)) fail('Нет такого ресурса',404)
  const adding=method==='POST' && !id
  if(!adding && !(id && ['PUT','DELETE'].includes(method))) fail('Недопустимый метод',405)
  const old=adding ? null : get(table,id)
  if(method==='DELETE'){
    sql('DELETE FROM '+table+' WHERE id=?').run(id)
    return
  }
  id ||= (table==='trips'?'R-':'P-')+randomUUID().slice(0,8).toUpperCase()
  if(table==='trips'){
    const destination=name(b.destination), ferry=name(b.ferry)
    get('ferries',ferry)
    if(!sql('SELECT name FROM destinations WHERE name=?').get(destination)) fail('Выберите пункт назначения')
    checkCapacity({id,ferry})
    sql(adding?'INSERT INTO trips(destination,ferry,id) VALUES(?,?,?)':'UPDATE trips SET destination=?,ferry=? WHERE id=?').run(destination,ferry,id)
  }else{
    const trip=get('trips',name(b.trip))
    if(old && get('trips',old.trip).destination!==trip.destination)
      fail('Перенос невозможен. Пункты назначения не совпадают',409)
    if(!['cargo','car'].includes(b.kind)) fail('Выберите тип пассажира')
    const vehicle=b.kind==='car'?name(b.vehicle):null
    const places=vehicle ? ['','light','truck','tractor'].indexOf(vehicle):0
    if(places<0) fail('Выберите тип автомобиля')
    sql(adding?'INSERT INTO items(trip,name,kind,vehicle,places,id) VALUES(?,?,?,?,?,?)':
      'UPDATE items SET trip=?,name=?,kind=?,vehicle=?,places=? WHERE id=?')
      .run(trip.id,name(b.name),b.kind,vehicle,places,id)
    checkCapacity(trip)
  }
}
function state(){
  return {destinations:all('destinations'),ferries:all('ferries'),trips:all('trips'),items:all('items')}
}
const files=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/style.css',['style.css','text/css']]])
export const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  try{
    const path=new URL(req.url,'http://localhost').pathname
    if(files.has(path)){
      const [file,type]=files.get(path)
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(readFileSync(new URL('./public/'+file,import.meta.url)))
    }
    res.setHeader('Content-Type','application/json; charset=utf-8')
    if(path==='/api/state' && req.method==='GET') return res.end(JSON.stringify(state()))
    const route=path.match(/^\/api\/(items|trips|destinations)(?:\/([\w-]+))?$/)
    if(!route) fail('Не найдено',404)
    let raw=''
    req.setEncoding('utf8')
    for await(const part of req){raw+=part;if(raw.length>8192) fail('Слишком большой запрос',413)}
    const body=JSON.parse(raw||'{}')
    db.exec('BEGIN IMMEDIATE')
    try{
      change(req.method,route[1],route[2],body||{})
      db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
    res.end(JSON.stringify(state()))
  }catch(e){
    res.statusCode=e.status || (e instanceof SyntaxError?400:500)
    res.end(JSON.stringify({error:e.status?e.message:'Ошибка обработки запроса'}))
  }
})
if(import.meta.main) server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
