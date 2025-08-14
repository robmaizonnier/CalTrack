/* CalTrack — GitHub Pages build (no backend) */
(function(){
  const $ = (sel)=>document.querySelector(sel);
  const $$ = (sel)=>Array.from(document.querySelectorAll(sel));
  const storeKey = 'caltrack.entries.v1';
  let entries = loadEntries();
  let charts = {};

  $$('.tab-btn').forEach(btn=>btn.addEventListener('click', ()=>{
    $$('.tab-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    $$('.tab').forEach(s=>s.classList.remove('active'));
    $('#tab-'+tab).classList.add('active');
    if(tab==='stats'){ renderCharts(); }
  }));

  const ts = $('#timestamp');
  const nowLocal = new Date();
  ts.value = formatForInput(nowLocal);

  $('#photo').addEventListener('change', async (e)=>{
    const files = e.target.files;
    const preview = $('#preview');
    preview.innerHTML = '';
    for(const f of files){
      const b64 = await fileToDataURL(f);
      const img = new Image();
      img.src = b64;
      preview.appendChild(img);
    }
  });

  $('#estimate').addEventListener('click', ()=>{
    const desc = ($('#desc').value || '').toLowerCase();
    const estimate = estimateCalories(desc);
    if(estimate){
      $('#calories').value = estimate;
      pulse($('#calories'));
    } else {
      alert('No estimate found. Try adding more detail (portion size, ingredients).');
    }
  });

  $('#entry-form').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const photoInput = $('#photo');
    const desc = $('#desc').value.trim();
    const calories = Number($('#calories').value || 0);
    const mealType = $('#mealType').value;
    const when = $('#timestamp').value ? new Date($('#timestamp').value) : new Date();
    let photoData = null;
    if(photoInput.files && photoInput.files[0]){
      photoData = await fileToDataURL(photoInput.files[0]);
    }
    if(!desc && !photoData){
      alert('Add a description or a photo.');
      return;
    }
    const entry = {
      id: crypto.randomUUID(),
      desc, calories, mealType,
      ts: when.toISOString(),
      photo: photoData
    };
    entries.unshift(entry);
    saveEntries();
    clearForm();
    renderEntries();
    updateKPIs();
  });

  $('#exportJson').addEventListener('click', ()=>{
    const blob = new Blob([JSON.stringify(entries, null, 2)], {type:'application/json'});
    downloadBlob(blob, 'caltrack-export.json');
  });
  $('#exportCsv').addEventListener('click', ()=>{
    const csv = toCSV(entries);
    const blob = new Blob([csv], {type:'text/csv'});
    downloadBlob(blob, 'caltrack-export.csv');
  });
  $('#importJson').addEventListener('change', async (e)=>{
    const file = e.target.files[0];
    if(!file) return;
    const text = await file.text();
    try {
      const data = JSON.parse(text);
      if(Array.isArray(data)){
        const map = new Map(entries.map(x=>[x.id,x]));
        for(const it of data){ map.set(it.id, it); }
        entries = [...map.values()].sort((a,b)=>new Date(b.ts)-new Date(a.ts));
        saveEntries(); renderEntries(); updateKPIs();
        alert('Import complete.');
      } else { alert('Invalid JSON format.'); }
    } catch(err){ alert('Could not parse JSON.'); }
  });
  $('#clearAll').addEventListener('click', ()=>{
    if(confirm('Delete ALL your entries? This cannot be undone.')){
      entries = []; saveEntries(); renderEntries(); updateKPIs(); destroyCharts();
    }
  });

  function renderEntries(){
    const wrap = $('#entries');
    if(entries.length===0){ wrap.innerHTML = '<div class="muted">No entries yet.</div>'; return;}
    wrap.innerHTML = '';
    for(const it of entries){
      const el = document.createElement('div'); el.className = 'entry';
      const thumb = document.createElement('div'); thumb.className = 'thumb';
      if(it.photo){ const img = new Image(); img.src = it.photo; thumb.appendChild(img); } else { thumb.textContent = 'no photo'; }
      const meta = document.createElement('div'); meta.className='meta';
      const desc = document.createElement('div'); desc.className='desc'; desc.textContent = it.desc || '—';
      const sub = document.createElement('div'); sub.className='sub';
      const dt = new Date(it.ts); sub.textContent = `${dt.toLocaleString([], {hour:'2-digit', minute:'2-digit', day:'2-digit', month:'short'})} · ${it.mealType || '—'}`;
      meta.appendChild(desc); meta.appendChild(sub);
      const right = document.createElement('div'); right.style.display='flex'; right.style.flexDirection='column'; right.style.alignItems='flex-end'; right.style.gap='6px';
      const cal = document.createElement('div'); cal.className='cal'; cal.textContent = it.calories ? `${it.calories} kcal` : '—';
      const row = document.createElement('div'); row.className='row-actions';
      const edit = document.createElement('button'); edit.className='ghost'; edit.textContent='Edit'; edit.addEventListener('click', ()=> editEntry(it.id));
      const del = document.createElement('button'); del.className='danger'; del.textContent='Delete'; del.addEventListener('click', ()=> deleteEntry(it.id));
      row.appendChild(edit); row.appendChild(del);
      right.appendChild(cal); right.appendChild(row);
      el.appendChild(thumb); el.appendChild(meta); el.appendChild(right);
      wrap.appendChild(el);
    }
  }

  function editEntry(id){
    const it = entries.find(x=>x.id===id); if(!it) return;
    const desc = prompt('Description', it.desc || ''); if(desc===null) return;
    const cal = prompt('Calories (kcal)', String(it.calories||0)); if(cal===null) return;
    const type = prompt('Meal type (breakfast/lunch/dinner/snack/drink/unspecified)', it.mealType||'unspecified'); if(type===null) return;
    it.desc = desc.trim(); it.calories = Number(cal)||0; it.mealType = type || 'unspecified';
    saveEntries(); renderEntries(); updateKPIs();
    if(document.querySelector('.tab-btn.active')?.dataset.tab==='stats'){ renderCharts(); }
  }

  function deleteEntry(id){
    if(!confirm('Delete this entry?')) return;
    entries = entries.filter(x=>x.id!==id); saveEntries(); renderEntries(); updateKPIs();
    if(document.querySelector('.tab-btn.active')?.dataset.tab==='stats'){ renderCharts(); }
  }

  function updateKPIs(){
    const today = new Date(); today.setHours(0,0,0,0);
    const todayCals = entries.filter(e=>{ const d = new Date(e.ts); d.setHours(0,0,0,0); return d.getTime()===today.getTime(); })
                             .reduce((a,b)=>a+(Number(b.calories)||0),0);
    document.getElementById('kpi-today').textContent = Math.round(todayCals);

    const last7 = filterDays(entries, 7);
    const avg7 = averageDaily(last7, 7);
    document.getElementById('kpi-7d').textContent = Math.round(avg7);

    const last30 = filterDays(entries, 30);
    const avg30 = averageDaily(last30, 30);
    document.getElementById('kpi-30d').textContent = Math.round(avg30);
  }

  function renderCharts(){
    const ctxDaily = document.getElementById('chartDaily');
    const ctxByMeal = document.getElementById('chartByMeal');
    const ctxMv = document.getElementById('chartMovingAvg');
    destroyCharts();

    const last30 = filterDays(entries, 30);
    const byDay = groupByDay(last30);
    const labels = Object.keys(byDay).sort();
    const values = labels.map(k=> byDay[k].reduce((s,x)=>s+(Number(x.calories)||0),0));
    charts.daily = new Chart(ctxDaily, {
      type:'line', data:{ labels, datasets:[{ label:'kcal', data:values, tension:.3, fill:false }] },
      options:{ responsive:true, plugins:{ legend:{ display:false }}, scales:{ y:{ beginAtZero:true } } }
    });

    const byMeal = last30.reduce((acc,e)=>{ const k=(e.mealType||'unspecified').toLowerCase(); (acc[k] ||= []).push(e); return acc; },{});
    const mealLabels = Object.keys(byMeal);
    const mealValues = mealLabels.map(k => byMeal[k].reduce((s,x)=>s+(Number(x.calories)||0),0));
    charts.byMeal = new Chart(ctxByMeal, {
      type:'bar', data:{ labels: mealLabels, datasets:[{ label:'kcal', data: mealValues }]},
      options:{ responsive:true, plugins:{ legend:{ display:false }}, scales:{ y:{ beginAtZero:true } } }
    });

    const mv = movingAverage(values, 7);
    charts.mv = new Chart(ctxMv, {
      type:'line', data:{ labels, datasets:[{ label:'7-day avg', data: mv, tension:.3 }]},
      options:{ responsive:true, plugins:{ legend:{ display:false }}, scales:{ y:{ beginAtZero:true } } }
    });
  }
  function destroyCharts(){ Object.values(charts).forEach(c=>{ try{ c.destroy(); }catch{} }); charts = {}; }

  function loadEntries(){ try{ const raw = localStorage.getItem(storeKey); if(!raw) return []; const arr = JSON.parse(raw); if(!Array.isArray(arr)) return []; return arr.sort((a,b)=> new Date(b.ts)-new Date(a.ts)); }catch(e){ return []; } }
  function saveEntries(){ localStorage.setItem(storeKey, JSON.stringify(entries)); }
  function clearForm(){ document.getElementById('photo').value=''; document.getElementById('desc').value=''; document.getElementById('calories').value=''; document.getElementById('mealType').value='unspecified'; document.getElementById('preview').innerHTML=''; document.getElementById('timestamp').value = formatForInput(new Date()); }
  function fileToDataURL(file){ return new Promise((resolve,reject)=>{ const fr=new FileReader(); fr.onload=()=>resolve(fr.result); fr.onerror=reject; fr.readAsDataURL(file); }); }
  function pulse(el){ el.animate([{boxShadow:'var(--ring)'},{boxShadow:'none'}],{duration:600}); }
  function formatForInput(d){ const pad=(n)=> String(n).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function filterDays(list, days){ const cutoff = new Date(); cutoff.setHours(0,0,0,0); cutoff.setDate(cutoff.getDate()-days+1); return list.filter(e=> new Date(e.ts) >= cutoff); }
  function groupByDay(list){ return list.reduce((acc,it)=>{ const d=new Date(it.ts).toISOString().slice(0,10); (acc[d] ||= []).push(it); return acc; },{}); }
  function averageDaily(list, windowDays){ const byDay = groupByDay(list); let days = windowDays; const distinct = Object.keys(byDay).length; if(distinct>0 && distinct<windowDays) days = distinct; const total = list.reduce((s,x)=>s+(Number(x.calories)||0),0); return days ? (total/days) : 0; }
  function movingAverage(values, window){ const out=[]; for(let i=0;i<values.length;i++){ const start=Math.max(0,i-window+1); const slice=values.slice(start,i+1); const avg = slice.reduce((a,b)=>a+b,0)/slice.length; out.push(Math.round(avg)); } return out; }
  function toCSV(rows){ const header=['id','timestamp','description','calories','mealType']; const lines=[header.join(',')]; for(const r of rows){ const line=[r.id,r.ts,csvEscape(r.desc||''),r.calories||0,(r.mealType||'')].join(','); lines.push(line);} return lines.join('\n'); }
  function csvEscape(s){ if(s.includes(',')||s.includes('"')||s.includes('\n')){ return '"'+s.replace(/"/g,'""')+'"'; } return s; }
  function downloadBlob(blob, filename){ const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url), 1000); }

  // Simple keyword calorie map (editable in-place)
  const CAL_MAP = [
    ['banana',105],['apple',95],['orange',62],['pear',101],
    ['flat white',150],['latte',190],['cappuccino',120],['americano',10],
    ['beer',150],['pint',200],['wine',125],['gin and tonic',120],
    ['chicken salad',350],['caesar salad',470],['salad',200],
    ['pizza slice',285],['pizza',700],['burger',550],['fries',365],
    ['oatmeal',160],['porridge',160],['granola bar',190],
    ['yogurt',120],['greek yogurt',140],['egg',78],['omelette',300],
    ['sandwich',400],['wrap',450],['sushi',250],['poke bowl',600],
    ['curry',650],['butter chicken',720],['biryani',650],
    ['rice',200],['noodles',400],['pasta',400],
    ['steak',700],['salmon',400],['tofu',150]
  ];
  function estimateCalories(desc){
    if(!desc) return null;
    let total=0,hits=0;
    for(const [k,kcal] of CAL_MAP){ if(desc.includes(k)){ total+=kcal; hits++; } }
    if(hits===0){
      const m = desc.match(/(\d{2,4})\s?(g|ml)/); if(m){ const grams=parseInt(m[1],10); return Math.max(0, Math.round(grams*1.0)); }
      return null;
    }
    return Math.round(total);
  }

  renderEntries(); updateKPIs();
})();