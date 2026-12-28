const $=s=>document.querySelector(s)
const dialog=$('dialog'), form=$('form')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const types={light:'Легковой',truck:'Грузовой',tractor:'Тягач с прицепом'}
let data,selected
async function api(path,method='GET',body){
  const res=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const result=await res.json()
  if(!res.ok) throw Error(result.error)
  data=result
}
function edit(title,fields,path,method='POST',action='Сохранить'){
  $('h2').textContent=title
  $('#fields').innerHTML=fields
  $('#save').textContent=action
  $('#save').classList.toggle('danger',method==='DELETE')
  $('[role=alert]').textContent=''
  dialog.showModal()
  form.onsubmit=async e=>{
    e.preventDefault()
    $('#save').disabled=true
    try{
      await api(path,method,Object.fromEntries(new FormData(form)))
      if(path==='trips') selected=data.trips.at(-1).id
      dialog.close()
      render()
    }catch(error){$('[role=alert]').textContent=error.message}
    finally{$('#save').disabled=false}
  }
}
$('#cancel').onclick=()=>dialog.close()
const input=(label,value='')=>`<label>${label}<input required maxlength="80" name="name" value="${esc(value)}"></label>`
function select(label,key,options,value){
  return `<label>${label}<select name="${key}">${options.map(([id,text])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`
}
$('#dest').onclick=()=>edit('Новый пункт назначения',input('Название'),'destinations')
$('#newTrip').onclick=()=>tripForm()
function tripForm(t){
  edit(t?'Рейс '+t.id:'Новый рейс',
    select('Пункт назначения','destination',data.destinations.map(d=>[d.name,d.name]),t?.destination)+
    select('Паром','ferry',data.ferries.map(f=>[f.id,`${f.name} (${f.id}) · мест — ${f.parking}, ячеек — ${f.cells}`]),t?.ferry),
    t?'trips/'+t.id:'trips',t?'PUT':'POST')
}
function itemForm(i,move=false){
  const trips=data.trips.filter(t=>move?t.id!==selected:t.id===selected)
  edit(move?'Перенести на другой рейс':i?'Изменить '+i.id:'Добавить груз или автомобиль',
    select(move?'Новый рейс':'Рейс','trip',trips.map(t=>[t.id,t.destination+' · '+t.id]))+
    input('Наименование',i?.name)+select('Тип пассажира','kind',[['cargo','Груз'],['car','Автомобиль']],i?.kind)+
    select('Тип автомобиля','vehicle',Object.entries(types).map(([v,n],k)=>[v,n+' · '+(k+1)+' маш.']),i?.vehicle),
    i?'items/'+i.id:'items',i?'PUT':'POST',move?'Перенести':'Сохранить')
  const {kind,vehicle}=form.elements
  kind.onchange=()=>vehicle.parentElement.hidden=kind.value!=='car'
  kind.onchange()
  if(move) for(const el of [form.elements.name,kind,vehicle]) el.parentElement.hidden=true
  else form.elements.trip.parentElement.hidden=true
}
function meter(label,n,max){
  return `<div class="meter">${label}<b>${n} / ${max}</b><progress value="${n}" max="${max}"></progress></div>`
}
function render(){
  const {trips,items,ferries}=data
  const t=trips.find(x=>x.id===selected)||trips[0]
  selected=t?.id
  const article=$('article')
  $('aside').innerHTML=trips.map(x=>`<button class="${x===t?'active':''}"><strong>${esc(x.destination)}</strong><small>${x.id} · ${ferries.find(f=>f.id===x.ferry).name}</small></button>`).join('')
  document.querySelectorAll('aside button').forEach((btn,k)=>btn.onclick=()=>{selected=trips[k].id;render()})
  if(!t){
    article.innerHTML='<div class="empty"><h2>Пока нет рейсов</h2>Нажмите «Новый рейс», чтобы выбрать направление и паром.</div>'
    return
  }
  const f=ferries.find(x=>x.id===t.ferry), rows=items.filter(i=>i.trip===selected)
  article.innerHTML=`<small>РЕЙС · ${selected}</small><section><h2>${esc(t.destination)}</h2><button id="edit">Изменить</button><button class="red" id="delete">Удалить</button></section>
  Паром «${f.name}» · ${f.id}
  <div class="meters">${meter('Машиноместа',rows.reduce((s,i)=>s+i.places,0),f.parking)}${meter('Грузовые ячейки',rows.filter(i=>!i.places).length,f.cells)}</div>
  <section><h3>Грузы и автомобили · ${rows.length}</h3><button class="primary" id="add">+ Добавить</button></section>
  ${rows.map(i=>`<div class="row"><div><strong>${esc(i.name)}</strong><small>${i.id} · ${i.places?types[i.vehicle]+' · '+i.places+' маш.':'Груз · 1 ячейка'}</small></div>
  <button>Изменить</button><button ${trips.length<2?'disabled title="Добавьте второй рейс"':''}>Перенести</button><button class="red">Удалить</button></div>`).join('')||'<div class="empty">Список пуст. Добавьте первый груз или автомобиль.</div>'}`
  $('#add').onclick=()=>itemForm()
  $('#edit').onclick=()=>tripForm(t)
  $('#delete').onclick=()=>edit('Удалить рейс '+selected+'?','Все записи рейса также будут удалены.','trips/'+selected,'DELETE','Удалить')
  document.querySelectorAll('.row').forEach((row,k)=>{
    const i=rows[k], [change,move,remove]=row.querySelectorAll('button')
    change.onclick=()=>itemForm(i)
    move.onclick=()=>itemForm(i,true)
    remove.onclick=()=>edit('Удалить запись?',esc(i.name),'items/'+i.id,'DELETE','Удалить')
  })
}
api('state').then(render).catch(e=>$('article').textContent=e.message)
