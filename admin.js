const $ = (sel) => document.querySelector(sel);
const LS_DATA = "aamal_data";
const LS_THEME = "aamal_theme";
const LS_FAV = "aamal_favorites";
const LS_SITE_SETTINGS = "aamal_site_settings";
const LS_GITHUB_TOKEN = "aamal_github_token";
let siteSettings = (typeof SITE_SETTINGS !== "undefined") ? JSON.parse(JSON.stringify(SITE_SETTINGS)) : {hijriDate:null,todayTitle:"أعمال اليوم",todayItems:[]};

let workingData = null;

// ==================== إعداد قاعدة البيانات (IndexedDB) ====================
window.dbPromise = new Promise((resolve, reject) => {
  const request = indexedDB.open("AamalAudioDB", 1);
  request.onupgradeneeded = (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function saveAudioToDB(key, fileBlob) {
  const db = await window.dbPromise;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("audio", "readwrite");
    tx.objectStore("audio").put(fileBlob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ==================== الوضع الليلي ====================
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("#themeToggle").innerHTML = theme === "dark" ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
  localStorage.setItem(LS_THEME, theme);
}
function initTheme() {
  applyTheme("light");
}
$("#themeToggle").addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
});

// ==================== تحميل البيانات ====================
function mergePublishedAndLocal(published, local) {
  const merged = JSON.parse(JSON.stringify(published));
  Object.keys(local || {}).forEach((monthKey) => {
    const localMonth = local[monthKey];
    if (!localMonth || typeof localMonth !== "object") return;
    if (!merged[monthKey]) {
      merged[monthKey] = JSON.parse(JSON.stringify(localMonth));
      return;
    }

    const publishedSections = Array.isArray(merged[monthKey].sections) ? merged[monthKey].sections : [];
    const localSections = Array.isArray(localMonth.sections) ? localMonth.sections : [];
    if (Object.prototype.hasOwnProperty.call(localMonth, "locked")) merged[monthKey].locked = localMonth.locked === true;
    const usedLocal = new Set();

    merged[monthKey].sections = publishedSections.map((publishedSection) => {
      const matchIndex = localSections.findIndex((localSection, index) => {
        if (usedLocal.has(index) || !localSection) return false;
        return (publishedSection.title && localSection.title === publishedSection.title) ||
          (publishedSection.file && localSection.file === publishedSection.file);
      });
      if (matchIndex < 0) return publishedSection;
      usedLocal.add(matchIndex);
      return localSections[matchIndex];
    });

    localSections.forEach((localSection, index) => {
      if (!usedLocal.has(index) && localSection) merged[monthKey].sections.push(localSection);
    });
  });
  return merged;
}

function loadWorkingData() {
  const publishedData = JSON.parse(JSON.stringify(DATA));
  workingData = publishedData;
  const saved = localStorage.getItem(LS_DATA);
  if (saved) {
    try {
      const localData = JSON.parse(saved);
      if (localData && typeof localData === "object" && !Array.isArray(localData)) {
        workingData = mergePublishedAndLocal(publishedData, localData);
      }
    } catch (e) {
      // تجاهل النسخة المحلية التالفة والاعتماد على بيانات الموقع المنشورة.
    }
  }
}

function persist() {
  localStorage.setItem(LS_DATA, JSON.stringify(workingData));
  localStorage.setItem(LS_SITE_SETTINGS, JSON.stringify(siteSettings));
  renderDashboard();
  setStatus("✅ تم الحفظ في المتصفح. استخدم 'تصدير data.js' لنشره.", "ok");
}

let statusTimer;
function setStatus(msg, type) {
  const el = $("#status");
  el.textContent = msg;
  el.className = "admin-status " + type;
  el.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.hidden = true; }, 5000);
}

// ==================== التنقل بين أقسام لوحة التحكم ====================
const pageTitles = {dashboard:"الرئيسية",notes:"ملاحظات",visual:"إدارة الأشهر والأقسام",today:"التاريخ وأعمال اليوم",publish:"إعدادات النشر",json:"محرر البيانات",favorites:"المفضلة",help:"المساعدة"};
function closeSidebar(){ $("#adminSidebar").classList.remove("open"); $("#sidebarBackdrop").classList.remove("show"); }
function showAdminTab(name){
  if (pageTitles[name]) history.replaceState({adminTab:name}, "", "#admin-" + name);
  document.querySelectorAll(".admin-nav-link").forEach(function(item){item.classList.toggle("active",item.dataset.tab===name);});
  document.querySelectorAll(".admin-panel").forEach(function(panel){panel.classList.toggle("active",panel.id==="tab-"+name);});
  $("#pageTitle").textContent=pageTitles[name]||"لوحة التحكم";
  if(name==="json") $("#jsonEditor").value=JSON.stringify(workingData,null,2);
  if(name==="favorites") renderAdminFavorites();
  if(name==="notes") renderNotesApp();
  if(name==="today") renderTodaySettings();
  closeSidebar();
}
document.querySelectorAll(".admin-nav-link").forEach(function(item){item.addEventListener("click",function(){showAdminTab(item.dataset.tab);});});
document.querySelectorAll("[data-go-tab]").forEach(function(item){item.addEventListener("click",function(){showAdminTab(item.dataset.goTab);});});
const LS_PRIVATE_NOTES = "aamal_private_notes_v1";
let privateNotesData = {folders:[], notes:[]};
let activeNotesFolder = null;
let editingPrivateNoteId = null;
let viewingPrivateNoteId = null;
let privateNotesSearchQuery = "";
function loadPrivateNotes() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_PRIVATE_NOTES) || "null");
    if (saved && Array.isArray(saved.folders) && Array.isArray(saved.notes)) privateNotesData = saved;
  } catch (e) { privateNotesData = {folders:[], notes:[]}; }
}
function savePrivateNotes() {
  try { localStorage.setItem(LS_PRIVATE_NOTES, JSON.stringify(privateNotesData)); setStatus("تم حفظ الملاحظات على هذا الجهاز فقط.", "ok"); return true; }
  catch (e) { setStatus("تعذر الحفظ. قد تكون مساحة التخزين في المتصفح ممتلئة.", "err"); return false; }
}
function privateNoteId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "note-" + Date.now() + "-" + Math.random().toString(36).slice(2,8); }
function noteEl(tag, cls, value) { const el=document.createElement(tag); if(cls)el.className=cls; if(value!==undefined)el.textContent=value; return el; }
function renderNotesApp() {
  const root=$("#notesApp"); if(!root)return; loadPrivateNotes(); root.innerHTML="";
  let folder=activeNotesFolder?privateNotesData.folders.find(f=>f.id===activeNotesFolder):null;
  if(activeNotesFolder&&!folder)activeNotesFolder=null;
  const toolbar=noteEl("div","notes-toolbar");
  if(folder){const back=noteEl("button","admin-btn","← جميع الملاحظات");back.type="button";back.onclick=()=>{activeNotesFolder=null;editingPrivateNoteId=null;viewingPrivateNoteId=null;renderNotesApp();};toolbar.appendChild(back);}
  const add=noteEl("button","admin-btn primary","+ ملاحظة جديدة");add.type="button";add.onclick=()=>openPrivateNoteEditor();toolbar.appendChild(add);
  if(!folder){const create=noteEl("button","admin-btn","+ إنشاء مجلد");create.type="button";create.onclick=createPrivateFolder;toolbar.appendChild(create);}
  root.appendChild(toolbar);
  const searchWrap=noteEl("div","notes-search-wrap");
  const searchLabel=noteEl("label","notes-search-label","البحث في الملاحظات");
  const searchInput=noteEl("input","notes-search-input");
  searchInput.type="search";searchInput.placeholder="ابحث عن كلمة أو عبارة داخل العناوين والنصوص...";
  searchInput.value=privateNotesSearchQuery;searchLabel.appendChild(searchInput);searchWrap.appendChild(searchLabel);
  root.appendChild(searchWrap);
  if(folder){
    const head=noteEl("div","notes-folder-heading");head.appendChild(noteEl("h3","",folder.name));
    const actions=noteEl("div","notes-folder-actions");
    const rename=noteEl("button","admin-btn","إعادة تسمية");rename.type="button";rename.onclick=()=>renamePrivateFolder(folder.id);
    const del=noteEl("button","admin-btn danger","حذف المجلد");del.type="button";del.onclick=()=>deletePrivateFolder(folder.id);
    actions.append(rename,del);head.appendChild(actions);root.appendChild(head);
  }
  if(editingPrivateNoteId!==null){renderPrivateNoteEditor(root,editingPrivateNoteId);return;}
  if(viewingPrivateNoteId!==null){renderPrivateNoteView(root,viewingPrivateNoteId);return;}
  if(!folder){
    root.appendChild(noteEl("h3","notes-section-title","المجلدات"));
    const grid=noteEl("div","notes-folder-grid");
    privateNotesData.folders.forEach(f=>{const card=noteEl("button","notes-folder-card");card.type="button";card.append(noteEl("span","notes-folder-icon","📁"),noteEl("strong","",f.name),noteEl("small","",(f.notes||[]).length+" ملف نصي"));card.onclick=()=>{activeNotesFolder=f.id;renderNotesApp();};grid.appendChild(card);});
    if(!privateNotesData.folders.length)grid.appendChild(noteEl("p","notes-empty-hint","لم تنشئ مجلدات بعد."));
    root.appendChild(grid);
  }
  const notes=folder?(folder.notes||[]):privateNotesData.notes;
  const query=privateNotesSearchQuery.trim().toLocaleLowerCase();
  if(query){
    const matches=[];
    (privateNotesData.notes||[]).forEach(n=>matches.push({note:n,folderId:null,folderName:"ملاحظات عامة"}));
    privateNotesData.folders.forEach(f=>(f.notes||[]).forEach(n=>matches.push({note:n,folderId:f.id,folderName:f.name})));
    const filtered=matches.filter(x=>(x.note.title||"").toLocaleLowerCase().includes(query)||(x.note.content||"").toLocaleLowerCase().includes(query));
    root.appendChild(noteEl("h3","notes-section-title","نتائج البحث ("+filtered.length+")"));
    const list=noteEl("div","notes-list");
    filtered.forEach(x=>{
      const card=noteEl("article","notes-note-card"),head=noteEl("div","notes-note-head");
      const open=noteEl("button","notes-note-title-button",x.note.title||"ملاحظة بدون عنوان");
      open.type="button";open.onclick=()=>{activeNotesFolder=x.folderId;viewingPrivateNoteId=x.note.id;renderNotesApp();};
      head.appendChild(open);card.appendChild(head);
      card.appendChild(noteEl("small","notes-search-location","داخل: "+x.folderName));
      const content=x.note.content||"",at=content.toLocaleLowerCase().indexOf(query);
      if(at>=0){const from=Math.max(0,at-65),to=Math.min(content.length,at+query.length+100);let excerpt=(from?"…":"")+content.slice(from,to)+(to<content.length?"…":"");card.appendChild(noteEl("p","notes-search-excerpt",excerpt));}
      list.appendChild(card);
    });
    if(!filtered.length)list.appendChild(noteEl("p","notes-empty-hint","لا توجد نتائج مطابقة. جرّب كلمة أخرى."));
    root.appendChild(list);
  }else{
    root.appendChild(noteEl("h3","notes-section-title",folder?"الملفات النصية":"الملاحظات العامة"));
    const list=noteEl("div","notes-list");
    notes.forEach(n=>{
      const card=noteEl("article","notes-note-card"),head=noteEl("div","notes-note-head");
      const titleButton=noteEl("button","notes-note-title-button",n.title||"ملاحظة بدون عنوان");
      titleButton.type="button";titleButton.onclick=()=>{viewingPrivateNoteId=n.id;renderNotesApp();};
      const titleMenu=noteEl("div","notes-title-menu");
      const rename=noteEl("button","admin-btn","تعديل العنوان");
      rename.type="button";rename.onclick=()=>renamePrivateNoteTitle(n.id);
      const del=noteEl("button","admin-btn danger","حذف");
      del.type="button";del.onclick=()=>deletePrivateNote(n.id);
      titleMenu.append(rename,del);head.append(titleButton,titleMenu);card.appendChild(head);list.appendChild(card);
    });
    if(!notes.length)list.appendChild(noteEl("p","notes-empty-hint",folder?"هذا المجلد فارغ. أضف إليه ملفاً نصياً.":"لا توجد ملاحظات بعد. أضف ملاحظة جديدة أو أنشئ مجلداً."));
    root.appendChild(list);
  }
  searchInput.addEventListener("input",()=>{privateNotesSearchQuery=searchInput.value;const pos=searchInput.selectionStart;renderNotesApp();const next=$("#notesApp .notes-search-input");if(next){next.focus();next.setSelectionRange(pos,pos);}});

}
function createPrivateFolder(){const name=prompt("اكتب اسم المجلد:");if(!name||!name.trim())return;privateNotesData.folders.push({id:privateNoteId(),name:name.trim(),notes:[]});if(savePrivateNotes())renderNotesApp();}
function renamePrivateFolder(id){const f=privateNotesData.folders.find(x=>x.id===id);if(!f)return;const name=prompt("اكتب الاسم الجديد للمجلد:",f.name);if(!name||!name.trim())return;f.name=name.trim();if(savePrivateNotes())renderNotesApp();}
function deletePrivateFolder(id){const f=privateNotesData.folders.find(x=>x.id===id);if(!f||!confirm("حذف المجلد وجميع الملفات النصية الموجودة داخله؟"))return;privateNotesData.folders=privateNotesData.folders.filter(x=>x.id!==id);activeNotesFolder=null;if(savePrivateNotes())renderNotesApp();}

function renamePrivateNoteTitle(id){
  const folder=activeNotesFolder?privateNotesData.folders.find(f=>f.id===activeNotesFolder):null;
  const notes=folder?(folder.notes||[]):privateNotesData.notes;
  const note=notes.find(n=>n.id===id);if(!note)return;
  const title=prompt("اكتب عنوان الملاحظة الجديد:",note.title||"");
  if(title===null||!title.trim())return;
  note.title=title.trim();note.updatedAt=new Date().toISOString();
  if(savePrivateNotes())renderNotesApp();
}
function renderPrivateNoteView(root,id){
  const folder=activeNotesFolder?privateNotesData.folders.find(f=>f.id===activeNotesFolder):null;
  const notes=folder?(folder.notes||[]):privateNotesData.notes;
  const note=notes.find(n=>n.id===id);
  if(!note){viewingPrivateNoteId=null;renderNotesApp();return;}
  const toolbar=noteEl("div","notes-toolbar");
  const back=noteEl("button","admin-btn","← العودة إلى القائمة");back.type="button";
  back.onclick=()=>{viewingPrivateNoteId=null;renderNotesApp();};
  const edit=noteEl("button","admin-btn primary","تعديل الملاحظة");edit.type="button";
  edit.onclick=()=>{viewingPrivateNoteId=null;openPrivateNoteEditor(note.id);};
  toolbar.append(back,edit);root.appendChild(toolbar);
  const article=noteEl("article","notes-reading-card");
  article.appendChild(noteEl("h3","",note.title||"ملاحظة بدون عنوان"));
  const searchLabel=noteEl("label","notes-search-label","البحث داخل هذه الملاحظة");
  const search=noteEl("input","notes-search-input");
  search.type="search";search.placeholder="اكتب كلمة أو عبارة للبحث داخل النص...";
  const content=note.content||"";
  const result=noteEl("small","notes-search-location","");
  const body=noteEl("div","notes-reading-content",content);
  searchLabel.appendChild(search);article.append(searchLabel,result,body);
  search.addEventListener("input",()=>{
    const q=search.value.trim();body.textContent=content;
    if(!q){result.textContent="";return;}
    const lower=content.toLocaleLowerCase(),needle=q.toLocaleLowerCase();
    let count=0,pos=0;while((pos=lower.indexOf(needle,pos))!==-1){count++;pos+=needle.length;}
    result.textContent=count?"عدد مرات ظهور العبارة: "+count:"لا توجد نتائج داخل هذه الملاحظة.";
    const first=lower.indexOf(needle);if(first>=0){
      const before=content.slice(0,first),match=content.slice(first,first+q.length),after=content.slice(first+q.length);
      body.textContent="";body.append(document.createTextNode(before));
      const mark=document.createElement("mark");mark.textContent=match;body.append(mark,document.createTextNode(after));
      mark.scrollIntoView({block:"center",behavior:"smooth"});
    }
  });
  root.appendChild(article);
}

function openPrivateNoteEditor(id){viewingPrivateNoteId=null;editingPrivateNoteId=id||"new";renderNotesApp();}
function renderPrivateNoteEditor(root,id){
  const folder=activeNotesFolder?privateNotesData.folders.find(f=>f.id===activeNotesFolder):null,notes=folder?(folder.notes||[]):privateNotesData.notes;
  const existing=id!=="new"?notes.find(n=>n.id===id):null;if(id!=="new"&&!existing){editingPrivateNoteId=null;renderNotesApp();return;}
  const form=noteEl("form","notes-editor-card"),tl=noteEl("label","","عنوان النص"),title=noteEl("input","notes-title-input");
  title.type="text";title.maxLength=160;title.placeholder="اكتب عنوان الملاحظة";title.value=existing?existing.title:"";tl.appendChild(title);
  const bl=noteEl("label","","النص"),body=noteEl("textarea","notes-body-input");body.rows=12;body.placeholder="اكتب النص الذي تريد الاحتفاظ به هنا...";body.value=existing?existing.content:"";bl.appendChild(body);
  const actions=noteEl("div","notes-editor-actions"),save=noteEl("button","admin-btn primary","حفظ"),cancel=noteEl("button","admin-btn","إلغاء");save.type="submit";cancel.type="button";
  cancel.onclick=()=>{editingPrivateNoteId=null;renderNotesApp();};actions.append(save,cancel);form.append(tl,bl,actions);
  form.onsubmit=e=>{e.preventDefault();if(!body.value.trim()&&!title.value.trim()){setStatus("اكتب عنواناً أو نصاً قبل الحفظ.","err");return;}
    const item=existing||{id:privateNoteId()};item.title=title.value.trim()||"ملاحظة بدون عنوان";item.content=body.value;item.updatedAt=new Date().toISOString();if(!existing)notes.unshift(item);
    if(savePrivateNotes()){editingPrivateNoteId=null;renderNotesApp();}
  };
  root.appendChild(form);title.focus();
}
function deletePrivateNote(id){const folder=activeNotesFolder?privateNotesData.folders.find(f=>f.id===activeNotesFolder):null,notes=folder?(folder.notes||[]):privateNotesData.notes;if(!confirm("حذف هذه الملاحظة نهائياً من هذا الجهاز؟"))return;const i=notes.findIndex(n=>n.id===id);if(i>=0)notes.splice(i,1);if(savePrivateNotes())renderNotesApp();}

$("#sidebarToggle").addEventListener("click",function(){$("#adminSidebar").classList.add("open");$("#sidebarBackdrop").classList.add("show");});
$("#sidebarClose").addEventListener("click",closeSidebar);
$("#sidebarBackdrop").addEventListener("click",closeSidebar);

function renderDashboard(){
  var months=Object.keys(workingData||{});
  var sectionCount=0,workCount=0;
  months.forEach(function(key){
    var sections=workingData[key].sections||[];
    sectionCount+=sections.length;
    sections.forEach(function(sec){workCount+=sec.items?sec.items.length:(sec.file?1:0);});
  });
  $("#dashboardStats").innerHTML=
    '<div class="stat-card"><div class="stat-icon"><i class="fa-solid fa-calendar-days"></i></div><div><strong>'+months.length+'</strong><span>إجمالي الأشهر</span></div></div>'+
    '<div class="stat-card"><div class="stat-icon"><i class="fa-solid fa-layer-group"></i></div><div><strong>'+sectionCount+'</strong><span>إجمالي الأقسام</span></div></div>'+
    '<div class="stat-card"><div class="stat-icon"><i class="fa-solid fa-music"></i></div><div><strong>'+workCount+'</strong><span>الأعمال والملفات</span></div></div>';
  var names={rajab:"شهر رجب",shaban:"شهر شعبان",ramadan:"شهر رمضان"};
  $("#dashboardMonths").innerHTML=months.map(function(key){
    var locked = workingData[key].locked === true;
    return '<article class="month-card"><h3>'+(names[key]||workingData[key].title||key)+'</h3><p>'+(workingData[key].sections||[]).length+' قسماً في هذا الشهر · '+(locked?'مقفل':'مفتوح')+'</p><button type="button" data-open-month="'+key+'">عرض الأقسام وإدارتها ←</button></article>';
  }).join("");
  document.querySelectorAll("[data-open-month]").forEach(function(btn){
    btn.addEventListener("click",function(){
      showAdminTab("visual");
      var index=months.indexOf(btn.dataset.openMonth);
      var blocks=document.querySelectorAll(".admin-month-block");
      if(blocks[index]) blocks[index].scrollIntoView({behavior:"smooth",block:"start"});
    });
  });
}

// إنشاء شهر جديد
$("#addMonthBtn").addEventListener("click", () => {
  const title = prompt("اكتب اسم الشهر الجديد:");
  if (!title || !title.trim()) return;
  const cleanTitle = title.trim();
  let key = "month-" + cleanTitle.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (key === "month-") key = "month-" + Date.now();
  if (workingData[key]) key += "-" + Date.now();
  workingData[key] = {title:cleanTitle,sections:[],locked:true};
  renderVisual();
  renderDashboard();
  setStatus("تم إنشاء الشهر. أضف أقسامه ثم احفظ التعديلات وانشرها.", "ok");
});

// تنسيق عنوان العرض في لوحة الإدارة وفق قواعد عناوين قائمة الموقع، دون تغيير العنوان المخزن.
function getAdminShortTitle(item, monthKey) {
  // اعرض العنوان كما هو محفوظ، ليطابق ما يظهر في الموقع وما يحرره المستخدم.
  return String(item && item.title || "").trim();
}

// ==================== المحرر المرئي ====================
function renderVisual() {
  const root = $("#visualEditor");
  root.innerHTML = "";
  const monthNames = { rajab: "رجب", shaban: "شعبان", ramadan: "رمضان" };

  Object.keys(workingData).forEach((monthKey) => {
    const month = workingData[monthKey];
    const block = document.createElement("div");
    block.className = "admin-month-block";
    const header = document.createElement("div");
    header.className = "admin-month-header";
    const headerTitle = document.createElement("button");
    headerTitle.type = "button";
    headerTitle.className = "month-title-toggle";
    headerTitle.innerHTML = '<span>' + (monthNames[monthKey] || month.title) + '</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
    headerTitle.setAttribute("aria-expanded", "false");
    const sectionsWrap = document.createElement("div");
    sectionsWrap.className = "admin-month-sections";
    sectionsWrap.hidden = true;
    headerTitle.addEventListener("click", () => {
      sectionsWrap.hidden = !sectionsWrap.hidden;
      headerTitle.setAttribute("aria-expanded", String(!sectionsWrap.hidden));
      const icon = headerTitle.querySelector("i");
      if (icon) icon.className = sectionsWrap.hidden ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-up";
    });
    const lockBtn = document.createElement("button");
    lockBtn.type = "button";
    lockBtn.className = "month-lock-toggle " + (month.locked ? "is-locked" : "is-open");
    lockBtn.innerHTML = month.locked
      ? '<i class="fa-solid fa-lock"></i> الشهر مقفل'
      : '<i class="fa-solid fa-lock-open"></i> الشهر مفتوح';
    lockBtn.setAttribute("aria-pressed", String(month.locked === true));
    lockBtn.addEventListener("click", () => {
      month.locked = !month.locked;
      localStorage.setItem(LS_DATA, JSON.stringify(workingData));
      renderVisual();
      renderDashboard();
      setStatus(month.locked ? "تم قفل الشهر محلياً. اضغط «نشر التعديلات» ليظهر القفل للزوار." : "تم فتح الشهر محلياً. اضغط «نشر التعديلات» ليظهر التغيير للزوار.", "ok");
    });
    header.append(headerTitle, lockBtn);
    block.appendChild(header);

    month.sections.forEach((sec, si) => {
      const row = document.createElement("div");
      row.className = "admin-section-row";

      const info = document.createElement("div");
      info.style.flex = "1";
      const displayedTitle = document.createElement("span");
      displayedTitle.className = "admin-section-title";
      displayedTitle.textContent = getAdminShortTitle(sec, monthKey);
      displayedTitle.title = String(sec.title || "");
      const displayedMeta = document.createElement("span");
      displayedMeta.className = "admin-section-meta";
      displayedMeta.textContent = Array.isArray(sec.items) ? "مجلد · " + sec.items.length + " عناصر" : (sec.file ? "ملف صوتي" : "مجلد");
      info.append(displayedTitle, displayedMeta);
      row.appendChild(info);

      // أزرار التحكم
      const btnEdit = document.createElement("button");
      btnEdit.className = "admin-icon-btn"; btnEdit.innerHTML = '<i class="fa-solid fa-pen"></i>';
      btnEdit.onclick = () => openSectionEditor(monthKey, si);

      const btnFirst = document.createElement("button");
      btnFirst.type = "button";
      btnFirst.className = "admin-icon-btn";
      btnFirst.title = "نقل إلى البداية";
      btnFirst.setAttribute("aria-label", "نقل القسم إلى البداية");
      btnFirst.innerHTML = '<i class="fa-solid fa-angles-up"></i>';
      btnFirst.disabled = si === 0;
      btnFirst.onclick = () => {
        if (si > 0) {
          const section = month.sections.splice(si, 1)[0];
          month.sections.unshift(section);
          renderVisual();
        }
      };

      const btnUp = document.createElement("button");
      btnUp.className = "admin-icon-btn"; btnUp.innerHTML = '<i class="fa-solid fa-arrow-up"></i>';
      btnUp.title = "نقل للأعلى";
      btnUp.onclick = () => { if (si > 0) { [month.sections[si-1], month.sections[si]] = [month.sections[si], month.sections[si-1]]; renderVisual(); } };

      const btnDown = document.createElement("button");
      btnDown.className = "admin-icon-btn"; btnDown.innerHTML = '<i class="fa-solid fa-arrow-down"></i>';
      btnDown.title = "نقل للأسفل";
      btnDown.onclick = () => { if (si < month.sections.length - 1) { [month.sections[si+1], month.sections[si]] = [month.sections[si], month.sections[si+1]]; renderVisual(); } };

      const btnLast = document.createElement("button");
      btnLast.type = "button";
      btnLast.className = "admin-icon-btn";
      btnLast.title = "نقل إلى النهاية";
      btnLast.setAttribute("aria-label", "نقل القسم إلى النهاية");
      btnLast.innerHTML = '<i class="fa-solid fa-angles-down"></i>';
      btnLast.disabled = si === month.sections.length - 1;
      btnLast.onclick = () => {
        if (si < month.sections.length - 1) {
          const section = month.sections.splice(si, 1)[0];
          month.sections.push(section);
          renderVisual();
        }
      };

      const btnDel = document.createElement("button");
      btnDel.className = "admin-icon-btn danger"; btnDel.innerHTML = '<i class="fa-solid fa-trash"></i>';
      btnDel.onclick = () => { if (confirm("حذف هذا القسم؟")) { month.sections.splice(si, 1); renderVisual(); } };

      row.appendChild(btnEdit); row.appendChild(btnFirst); row.appendChild(btnUp); row.appendChild(btnDown); row.appendChild(btnLast); row.appendChild(btnDel);
      sectionsWrap.appendChild(row);
    });

    const addActions = document.createElement("div");
    addActions.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px";
    const addFileBtn = document.createElement("button");
    addFileBtn.type = "button"; addFileBtn.className = "admin-add-btn";
    addFileBtn.textContent = "+ إضافة ملف صوتي";
    addFileBtn.onclick = () => openSectionEditor(monthKey, -1, "file");
    const addFolderBtn = document.createElement("button");
    addFolderBtn.type = "button"; addFolderBtn.className = "admin-add-btn";
    addFolderBtn.textContent = "+ إضافة قسم فرعي";
    addFolderBtn.onclick = () => openSectionEditor(monthKey, -1, "folder");
    addActions.append(addFileBtn, addFolderBtn);
    sectionsWrap.appendChild(addActions);
    block.appendChild(sectionsWrap);
    root.appendChild(block);
  });
}

// ==================== محرر القسم ====================
function openSectionEditor(monthKey, sectionIdx, requestedKind) {
  let isNew = sectionIdx === -1;
  let sec = isNew ? (requestedKind === "file" ? { title: "", file: "" } : { title: "", items: [] }) : JSON.parse(JSON.stringify(workingData[monthKey].sections[sectionIdx]));
  const entryKind = requestedKind || (Array.isArray(sec.items) || !sec.file ? "folder" : "file");
  
  $("#modalTitle").textContent = (isNew ? "إضافة " : "تعديل ") + (entryKind === "file" ? "ملف صوتي" : "قسم فرعي");
  const fileEditorHtml = entryKind === "file" ? `
    <div class="form-group">
      <label>الملف الصوتي</label>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <input type="text" id="f_file" value="${sec.file || ''}" placeholder="مسار الملف الصوتي، مثال: rajab/01.mp3" style="flex:1;min-width:180px">
        <button type="button" id="uploadAudioBtn" class="admin-btn primary" style="padding:0 15px"><i class="fa-solid fa-upload"></i> رفع من الهاتف</button>
      </div>
      <div class="hint">هذا العنصر ملف صوتي وليس مجلداً.</div>
      <input type="file" id="audioFileInput" accept="audio/*" hidden>
      <div id="fileReadingEditorHost"></div>
      <div id="audioUploadProgress" hidden style="margin-top:10px;padding:10px;border-radius:10px;background:var(--surface,#f3f5f3)">
        <div id="audioUploadMessage" style="font-size:13px;margin-bottom:7px">جارٍ تجهيز الملف...</div>
        <div style="height:8px;background:var(--border,#ddd);border-radius:20px;overflow:hidden">
          <div id="audioUploadBar" style="height:100%;width:0%;background:var(--accent,#176b45);transition:width .15s"></div>
        </div>
        <div id="audioUploadPercent" style="font-size:12px;text-align:left;margin-top:5px">0%</div>
      </div>
    </div>` : `
    <div class="form-group">
      <label>محتويات القسم الفرعي</label>
      <p class="hint">القسم الفرعي مجلد لتنظيم المحتوى، ولا تظهر بجانبه أزرار التشغيل أو التحميل. أضف بداخله ملفات صوتية أو أقساماً فرعية.</p>
      <div id="subItemsList"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <button type="button" id="addSubSectionBtn" class="admin-btn">+ إضافة قسم فرعي</button>
        <button type="button" id="addSubItemBtn" class="admin-btn">+ إضافة ملف صوتي</button>
      </div>
    </div>`;
  $("#modalBody").innerHTML = `
    <div class="form-group"><label>${entryKind === "file" ? "عنوان الملف" : "عنوان القسم الفرعي"}</label><input type="text" id="f_title" value="${sec.title || ''}"></div>
    ${fileEditorHtml}
    <div class="form-group">
      <label>الشهر الهجري للتذكير</label>
      <select id="f_hijriMonth">
        <option value="">— بدون —</option>
        <option value="rajab" ${sec.hijriMonth === 'rajab' ? 'selected' : ''}>رجب</option>
        <option value="shaban" ${sec.hijriMonth === 'shaban' ? 'selected' : ''}>شعبان</option>
        <option value="ramadan" ${sec.hijriMonth === 'ramadan' ? 'selected' : ''}>رمضان</option>
        <option value="all" ${sec.hijriMonth === 'all' ? 'selected' : ''}>كل الأشهر</option>
      </select>
    </div>
    <div class="form-group">
      <label for="f_hijriDays">أيام التذكير</label>
      <input type="text" id="f_hijriDays" value="${Array.isArray(sec.hijriDays) ? sec.hijriDays.join(',') : (sec.hijriDays || '')}" placeholder="مثال: 1,2,3 أو all">
      <p class="hint">اكتب رقم اليوم الهجري، أو عدة أرقام مفصولة بفواصل، أو all لكل الأيام.</p>
    </div>    <div class="form-group">
      <label for="f_hijriStart">وقت ظهور التذكير</label>
      <select id="f_hijriStart">
        <option value="start" ${sec.hijriStart !== "after_midday" ? "selected" : ""}>من بداية اليوم</option>
        <option value="after_midday" ${sec.hijriStart === "after_midday" ? "selected" : ""}>من بعد منتصف اليوم (الساعة 12 ظهراً)</option>
      </select>
      <p class="hint">اختر هذا الخيار لأعمال الليلة التي تريد ظهورها في البطاقة ابتداءً من الساعة 12 ظهراً من اليوم المحدد.</p>
    </div>
  `;

  let fileReadingEditor = null;
  if(entryKind==="file"){
    fileReadingEditor=createInlineReadingEditor($("#fileReadingEditorHost"),sec.reading||null);
  }
  let subItems = sec.items ? JSON.parse(JSON.stringify(sec.items)) : [];
  function renderSubItems(){
    const root=$("#subItemsList");
    if(!root) return;
    root.innerHTML="";
    function draw(nodes,container,depth){
      nodes.forEach((it,i)=>{
        const isFolder=Array.isArray(it.items) || !it.file;
        const card=document.createElement("div");
        card.style.cssText="display:flex;flex-direction:column;gap:8px;margin:9px 0;padding:11px;border:1px solid var(--border);border-radius:10px;margin-right:"+(depth*14)+"px;background:var(--card)";
        const kind=document.createElement("strong");
        kind.textContent=isFolder?"قسم فرعي (مجلد)":"ملف صوتي";
        kind.style.cssText="font-size:12px;color:var(--accent)";
        const row=document.createElement("div");
        row.style.cssText="display:flex;gap:6px;align-items:center;flex-wrap:wrap";
        const title=document.createElement("input");
        title.type="text";title.placeholder=isFolder?"عنوان القسم الفرعي":"عنوان الملف الصوتي";title.value=it.title||"";
        title.setAttribute("aria-label",title.placeholder);title.style.flex="2 1 180px";
        title.addEventListener("input",()=>it.title=title.value);
        row.appendChild(title);
        if(!isFolder){
          const file=document.createElement("input");
          file.type="text";file.placeholder="مسار الملف الصوتي";file.value=it.file||"";
          file.setAttribute("aria-label","مسار الملف الصوتي");file.style.flex="2 1 180px";
          file.addEventListener("input",()=>{if(file.value.trim())it.file=file.value.trim();else delete it.file;});
          row.appendChild(file);
        }
        const up=document.createElement("button");
        up.type="button";up.className="admin-icon-btn";up.title="نقل للأعلى";up.innerHTML='<i class="fa-solid fa-arrow-up"></i>';
        up.disabled=i===0;up.onclick=()=>{[nodes[i-1],nodes[i]]=[nodes[i],nodes[i-1]];renderSubItems();};
        const down=document.createElement("button");
        down.type="button";down.className="admin-icon-btn";down.title="نقل للأسفل";down.innerHTML='<i class="fa-solid fa-arrow-down"></i>';
        down.disabled=i===nodes.length-1;down.onclick=()=>{[nodes[i+1],nodes[i]]=[nodes[i],nodes[i+1]];renderSubItems();};
        const del=document.createElement("button");
        del.type="button";del.className="admin-icon-btn danger";del.title="حذف";del.innerHTML='<i class="fa-solid fa-trash"></i>';
        del.onclick=()=>{if(confirm("حذف هذا العنصر وكل ما بداخله؟")){nodes.splice(i,1);renderSubItems();}};
        row.append(up,down,del);card.append(kind,row);
        if(!isFolder){
          const readingHost=document.createElement("div");card.appendChild(readingHost);
          const inlineReading=createInlineReadingEditor(readingHost,it.reading||null,value=>{if(value)it.reading=value;else delete it.reading;});
        }
        if(isFolder){
          const actions=document.createElement("div");
          actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
          const addFolder=document.createElement("button");
          addFolder.type="button";addFolder.className="admin-btn";addFolder.textContent="+ إضافة قسم فرعي";
          addFolder.onclick=()=>{it.items.push({title:"",items:[]});renderSubItems();};
          const addFile=document.createElement("button");
          addFile.type="button";addFile.className="admin-btn";addFile.textContent="+ إضافة ملف صوتي";
          addFile.onclick=()=>{it.items.push({title:"",file:""});renderSubItems();};
          actions.append(addFolder,addFile);card.appendChild(actions);
          if(it.items.length){
            const nested=document.createElement("div");
            nested.style.cssText="border-right:2px solid var(--accent);padding-right:9px";
            draw(it.items,nested,depth+1);card.appendChild(nested);
          }
        }
        container.appendChild(card);
      });
    }
    draw(subItems,root,0);
  }
  if(entryKind==="folder"){
    renderSubItems();
    $("#addSubItemBtn").onclick=()=>{subItems.push({title:"",file:""});renderSubItems();};
    $("#addSubSectionBtn").onclick=()=>{subItems.push({title:"",items:[]});renderSubItems();};
  }

  // رفع الملف الصوتي متاح عند تحرير عنصر من نوع ملف فقط
  if(entryKind === "file"){
  $("#uploadAudioBtn").onclick = () => $("#audioFileInput").click();
  $("#audioFileInput").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const token = $("#githubToken").value.trim();
    if (!token) {
      setStatus("قبل رفع الصوت، أدخل رمز GitHub في إعدادات النشر ثم ارجع إلى القسم.", "err");
      showAdminTab("publish");
      e.target.value = "";
      return;
    }
    if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|aac|ogg|wav|opus)$/i.test(file.name)) {
      setStatus("اختر ملفاً صوتياً صالحاً.", "err"); e.target.value = ""; return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setStatus("حجم الملف أكبر من 25 ميغابايت. اختر ملفاً أصغر.", "err"); e.target.value = ""; return;
    }
    const safeName = file.name.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || ("audio-" + Date.now() + ".mp3");
    const repoPath = "audio/" + monthKey + "/" + safeName;
    const uploadButton = $("#uploadAudioBtn");
    const progress = $("#audioUploadProgress");
    const message = $("#audioUploadMessage");
    const bar = $("#audioUploadBar");
    const percent = $("#audioUploadPercent");
    const showProgress = (label, value) => {
      progress.hidden = false;
      message.textContent = label;
      if (value !== null) {
        const n = Math.max(0, Math.min(100, Math.round(value)));
        bar.style.width = n + "%";
        percent.textContent = n + "%";
      } else {
        bar.style.width = "35%";
        percent.textContent = "جارٍ التجهيز";
      }
    };
    uploadButton.disabled = true;
    uploadButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جارٍ الرفع...';
    showProgress("جارٍ تجهيز الملف الصوتي...", null);
    try {
      const headers = {"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"};
      const url = "https://api.github.com/repos/alaqeela14/aamal-rajab-shaban-ramadan/contents/" + repoPath.split("/").map(encodeURIComponent).join("/");
      showProgress("جارٍ التحقق من مسار الملف في GitHub...", null);
      const get = await fetch(url + "?ref=main", {headers});
      let sha = null;
      if (get.ok) { const existing = await get.json(); sha = existing.sha; }
      else if (get.status !== 404) { const err = await get.json(); throw new Error(err.message || "تعذر التحقق من الملف في GitHub."); }
      showProgress("جارٍ تجهيز بيانات الملف للإرسال...", null);
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i=0;i<bytes.length;i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
      const payload = {message:"إضافة ملف صوتي من لوحة التحكم: "+safeName,content:btoa(binary),branch:"main"};
      if (sha) payload.sha = sha;
      showProgress("جارٍ رفع الملف إلى GitHub...", 0);
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", url);
        Object.entries(headers).forEach(([key,value]) => xhr.setRequestHeader(key,value));
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) showProgress("جارٍ رفع الملف إلى GitHub...", event.loaded / event.total * 100);
        };
        xhr.onload = () => {
          let result = {};
          try { result = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
          if (xhr.status >= 200 && xhr.status < 300) resolve(result);
          else reject(new Error(result.message || "رفض GitHub رفع الملف."));
        };
        xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء رفع الملف."));
        xhr.onabort = () => reject(new Error("تم إلغاء رفع الملف."));
        xhr.send(JSON.stringify({...payload,content:payload.content}));
      });
      $("#f_file").value = monthKey + "/" + safeName;
      showProgress("اكتمل رفع الملف بنجاح. احفظ بيانات القسم ثم انشرها.", 100);
      setStatus("تم رفع الملف الصوتي بنجاح. احفظ بيانات القسم ثم انشرها.", "ok");
    } catch(err) {
      showProgress("فشل رفع الملف: " + err.message, 0);
      setStatus("تعذر رفع الملف: " + err.message, "err");
    } finally {
      uploadButton.disabled = false;
      uploadButton.innerHTML = '<i class="fa-solid fa-upload"></i> رفع من الهاتف';
      e.target.value = "";
    }
  };
  }

  function saveSectionForm() {
    const title = $("#f_title").value.trim();
    if (!title) { alert("أدخل عنوان القسم"); return false; }
    const newSec = { title };
    const file = entryKind === "file" ? $("#f_file").value.trim() : "";
    if (entryKind === "file" && !file) { alert("أدخل مسار الملف الصوتي أو ارفعه من الهاتف."); return false; }
    if (file) newSec.file = file;
    if (entryKind === "file" && fileReadingEditor) { const reading=fileReadingEditor.getValue(); if(reading)newSec.reading=reading; }
    const hm = $("#f_hijriMonth").value;
    if (hm) newSec.hijriMonth = hm;
    const hd = $("#f_hijriDays").value.trim();
    if (hd) newSec.hijriDays = hd === 'all' ? 'all' : hd.split(',').map(Number);    const hs = $("#f_hijriStart").value;
    if (hs === "after_midday") newSec.hijriStart = "after_midday";

    if (entryKind === "folder") {
      function cleanTree(nodes){
        return nodes.filter(it => (it.title || "").trim()).map(it => {
          const node = {title:it.title.trim()};
          if (Array.isArray(it.items) || !it.file) node.items = cleanTree(it.items || []);
          else { node.file = String(it.file).trim(); if (it.reading) node.reading = JSON.parse(JSON.stringify(it.reading)); }
          return node;
        });
      }
      newSec.items = cleanTree(subItems);
    }

    if (isNew) {
      workingData[monthKey].sections.push(newSec);
      sectionIdx = workingData[monthKey].sections.length - 1;
      isNew = false;
    } else {
      workingData[monthKey].sections[sectionIdx] = newSec;
    }

    // إبقاء نافذة التحرير مفتوحة بعد الحفظ، مع تحديث القائمة خلفها.
    sec = JSON.parse(JSON.stringify(newSec));
    renderVisual();
    renderDashboard();
    setStatus("تم حفظ القسم. يمكنك متابعة التعديل من المكان نفسه.", "ok");
    return true;
  }

  $("#modalSave").onclick = saveSectionForm;
  $("#modalPublish").onclick = () => {
    if (!saveSectionForm()) return;
    $("#publishBtn").click();
  };

  $("#modalCancel").onclick = () => $("#editModal").hidden = true;
  $("#editModal").hidden = false;
}

// ==================== التاريخ الرسمي وأعمال اليوم التلقائية ====================
function renderTodaySettings(){
  const root = $("#hijriOffsetSetting");
  if (!root) return;
  const offset = Number(siteSettings.hijriDayOffset || 0);
  root.value = Number.isInteger(offset) ? offset : 0;
  const label = $("#hijriOffsetDescription");
  if (label) {
    label.textContent = offset > 0
      ? "سيُعرض التاريخ متقدماً " + offset + " يوم."
      : offset < 0
        ? "سيُعرض التاريخ متأخراً " + Math.abs(offset) + " يوم."
        : "التاريخ مضبوط على المصدر الرسمي دون تقديم أو تأخير.";
  }
}
$("#saveHijriOffset")?.addEventListener("click", () => {
  const input = $("#hijriOffsetSetting");
  const value = Number(input.value);
  if (!Number.isInteger(value) || value < -30 || value > 30) {
    setStatus("أدخل عدداً صحيحاً بين -30 و30.", "err");
    return;
  }
  siteSettings.hijriDayOffset = value;
  localStorage.setItem(LS_SITE_SETTINGS, JSON.stringify(siteSettings));
  renderTodaySettings();
  setStatus("تم حفظ تعديل التاريخ على هذا الجهاز. اضغط «نشر التعديلات على الموقع» ليظهر للزوار.", "ok");
});
$("#resetHijriOffset")?.addEventListener("click", () => {
  siteSettings.hijriDayOffset = 0;
  localStorage.setItem(LS_SITE_SETTINGS, JSON.stringify(siteSettings));
  renderTodaySettings();
  setStatus("تم إلغاء تقديم وتأخير التاريخ على هذا الجهاز.", "ok");
});

// ==================== أدوات التصدير والحفظ ====================
$("#saveBtn").onclick = persist;
$("#exportBtn").onclick = () => {
    const content = "const AUDIO_BASE = \"audio/\";\nconst SITE_SETTINGS = " + JSON.stringify(siteSettings, null, 2) + ";\n\nconst DATA = " + JSON.stringify(workingData, null, 2) + ";\n";
  const blob = new Blob([content], { type: "text/javascript;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "data.js"; a.click();
  setStatus("✅ تم تصدير الملف، ضعه في الاستضافة.", "ok");
};

$("#importBtn").onclick = () => $("#importFile").click();
$("#importFile").onchange = (e) => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      let text = ev.target.result;
      if (text.includes("const DATA")) text = text.match(/const\s+DATA\s*=\s*({[\s\S]*});?\s*$/)[1];
      workingData = JSON.parse(text);
      renderVisual(); renderDashboard(); persist();
    } catch (err) { setStatus("❌ خطأ في الملف", "err"); }
  };
  reader.readAsText(file);
};

$("#resetBtn").onclick = () => {
  if (confirm("إعادة تعيين البيانات؟")) {
    localStorage.removeItem(LS_DATA);
    loadWorkingData();
    renderVisual();
    renderDashboard();
  }
};

$("#applyJsonBtn").onclick = () => {
  try {
    workingData = JSON.parse($("#jsonEditor").value);
    renderVisual(); renderDashboard(); setStatus("✅ تم التطبيق", "ok");
  } catch (e) { setStatus("❌ JSON غير صالح", "err"); }
};

function renderAdminFavorites() {
  const root = $("#adminFavContent");
  const favs = JSON.parse(localStorage.getItem(LS_FAV) || "[]");
  if (favs.length === 0) return root.innerHTML = "<p style='text-align:center'>لا توجد عناصر.</p>";
  root.innerHTML = favs.map((f, i) => `
    <div class="admin-section-row">
      <span class="admin-section-title">${f.title}</span>
      <button class="admin-icon-btn danger" onclick="removeFav(${i})"><i class="fa-solid fa-trash"></i></button>
    </div>
  `).join("");
}

window.removeFav = (i) => {
  const favs = JSON.parse(localStorage.getItem(LS_FAV) || "[]");
  favs.splice(i, 1);
  localStorage.setItem(LS_FAV, JSON.stringify(favs));
  renderAdminFavorites();
};


// ==================== أدوات محرر القراءة داخل كل ملف صوتي ====================
function sanitizeReadingHtml(html) {
  const doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
  const allowed = new Set(["DIV","P","BR","STRONG","B","EM","I","U","SPAN","BLOCKQUOTE","H2","H3","UL","OL","LI"]);
  const styleAllowed = new Set(["color","font-size","font-weight","font-style","text-decoration","text-align","background-color","font-family"]);
  function clean(node) {
    Array.from(node.childNodes).forEach(child => {
      if (child.nodeType === 1) {
        if (!allowed.has(child.tagName)) {
          clean(child);
          const fragment = doc.createDocumentFragment();
          while (child.firstChild) fragment.appendChild(child.firstChild);
          child.replaceWith(fragment);
          return;
        }
        Array.from(child.attributes).forEach(attr => { if (attr.name !== "style") child.removeAttribute(attr.name); });
        if (child.hasAttribute("style")) {
          const safe=[];
          Array.from(child.style).forEach(prop=>{if(styleAllowed.has(prop))safe.push(prop+":"+child.style.getPropertyValue(prop));});
          if(safe.length)child.setAttribute("style",safe.join(";"));else child.removeAttribute("style");
        }
        clean(child);
      } else if(child.nodeType!==3) child.remove();
    });
  }
  clean(doc.body);
  return doc.body.firstElementChild ? doc.body.firstElementChild.innerHTML : "";
}
function createInlineReadingEditor(host, initialReading, onChange) {
  const saved = initialReading || {};
  const style = Object.assign({fontSize:20,color:"#263a32",background:"#ffffff",fontFamily:"Tajawal",lineHeight:"1.8",textAlign:"right"},saved.style||{});
  const wrap=document.createElement("div");wrap.className="inline-reading-editor";
  wrap.innerHTML=`
    <details class="inline-reading-details" open>
      <summary><i class="fa-solid fa-book-open"></i> اكتب نص القراءة لهذا الملف الصوتي <span class="inline-reading-state">${saved.html?"يوجد نص محفوظ":"لا يوجد نص بعد"}</span></summary>
      <div class="inline-reading-body">
        <div class="inline-reading-toolbar">
          <button type="button" data-cmd="bold" title="عريض"><i class="fa-solid fa-bold"></i></button>
          <button type="button" data-cmd="italic" title="مائل"><i class="fa-solid fa-italic"></i></button>
          <button type="button" data-cmd="underline" title="تحته خط"><i class="fa-solid fa-underline"></i></button>
          <label>حجم المحدد <input type="number" min="10" max="48" value="20" data-selection-size></label>
          <button type="button" data-apply-size>تطبيق</button>
          <label>لون المحدد <input type="color" value="#176b45" data-selection-color></label>
          <button type="button" data-apply-color>تطبيق</button>
        </div>
        <div class="inline-reading-global">
          <strong>تنسيق النص الكامل</strong>
          <label>الحجم <input type="number" min="14" max="36" value="${parseInt(style.fontSize,10)||20}" data-global-size></label>
          <label>اللون <input type="color" value="${style.color}" data-global-color></label>
          <label>الخلفية <input type="color" value="${style.background}" data-global-bg></label>
          <label>الخط <select data-global-font><option value="Tajawal">Tajawal</option><option value="serif">نسخي</option><option value="sans-serif">واضح</option></select></label>
          <label>تباعد الأسطر <select data-global-line><option value="1.5">ضيق</option><option value="1.8">متوسط</option><option value="2.1">واسع</option><option value="2.4">واسع جداً</option></select></label>
          <label>المحاذاة <select data-global-align><option value="right">يمين</option><option value="center">وسط</option><option value="justify">ضبط</option></select></label>
        </div>
        <div class="inline-reading-editor-area" contenteditable="true" dir="rtl" data-placeholder="أدخل النص المكتوب لهذا الملف الصوتي هنا..."></div>
        <div class="inline-reading-actions"><button type="button" data-reset-style>إعادة التنسيق الافتراضي</button><button type="button" data-clear-text>مسح النص</button></div>
      </div>
    </details>`;
  host.appendChild(wrap);
  const q=(sel)=>wrap.querySelector(sel), editor=q(".inline-reading-editor-area");
  editor.innerHTML=saved.html||"";
  q("[data-global-font]").value=style.fontFamily;
  q("[data-global-line]").value=style.lineHeight;
  q("[data-global-align]").value=style.textAlign;
  function globalStyle(){
    return {fontSize:(q("[data-global-size]").value||20)+"px",color:q("[data-global-color]").value,background:q("[data-global-bg]").value,fontFamily:q("[data-global-font]").value,lineHeight:q("[data-global-line]").value,textAlign:q("[data-global-align]").value};
  }
  function update(){
    const st=globalStyle();
    editor.style.fontSize=st.fontSize;
    editor.style.color=st.color;
    editor.style.backgroundColor=st.background;
    editor.style.fontFamily=st.fontFamily;
    editor.style.lineHeight=st.lineHeight;
    editor.style.textAlign=st.textAlign;
    q(".inline-reading-state").textContent=editor.innerText.trim()?"تم إدخال نص":"لا يوجد نص بعد";
    if(onChange)onChange(getValue());
  }
  function getValue(){
    const html=sanitizeReadingHtml(editor.innerHTML);
    return html.replace(/<[^>]*>/g,"").trim()?{html,style:globalStyle()}:null;
  }
  wrap.querySelectorAll("[data-cmd]").forEach(btn=>btn.addEventListener("click",()=>{editor.focus();document.execCommand(btn.dataset.cmd,false,null);update();}));
  function selectedStyle(styles){
    editor.focus();const sel=window.getSelection();
    if(!sel||!sel.rangeCount||sel.isCollapsed){setStatus("حدد كلمة أو جملة أولاً لتطبيق التنسيق.","err");return;}
    const span=document.createElement("span");Object.assign(span.style,styles);
    const range=sel.getRangeAt(0);
    try{range.surroundContents(span);}catch(e){span.appendChild(range.extractContents());range.insertNode(span);}
    sel.removeAllRanges();update();
  }
  q("[data-apply-size]").addEventListener("click",()=>selectedStyle({fontSize:Math.max(10,Math.min(48,Number(q("[data-selection-size]").value)||20))+"px"}));
  q("[data-apply-color]").addEventListener("click",()=>selectedStyle({color:q("[data-selection-color]").value}));
  ["[data-global-size]","[data-global-color]","[data-global-bg]","[data-global-font]","[data-global-line]","[data-global-align]"].forEach(sel=>{q(sel).addEventListener("input",update);q(sel).addEventListener("change",update);});
  editor.addEventListener("input",update);
  q("[data-reset-style]").addEventListener("click",()=>{
    q("[data-global-size]").value=20;q("[data-global-color]").value="#263a32";q("[data-global-bg]").value="#ffffff";
    q("[data-global-font]").value="Tajawal";q("[data-global-line]").value="1.8";q("[data-global-align]").value="right";
    editor.querySelectorAll("[style]").forEach(el=>el.removeAttribute("style"));update();
  });
  q("[data-clear-text]").addEventListener("click",()=>{if(confirm("مسح النص المكتوب لهذا الملف؟")){editor.innerHTML="";update();}});
  update();
  return {getValue};
}


// التهيئة
initTheme();
try { const savedSettings=localStorage.getItem(LS_SITE_SETTINGS); if(savedSettings) siteSettings=JSON.parse(savedSettings); } catch(e) {}
loadWorkingData();
renderVisual();
renderDashboard();
// Restore the selected admin tab after refresh.
const initialAdminTab = location.hash.startsWith("#admin-") ? location.hash.slice(7) : "dashboard";
showAdminTab(pageTitles[initialAdminTab] ? initialAdminTab : "dashboard");
window.addEventListener("popstate", function () {
  const tab = location.hash.startsWith("#admin-") ? location.hash.slice(7) : "dashboard";
  showAdminTab(pageTitles[tab] ? tab : "dashboard");
});

// ==================== حفظ رمز GitHub على هذا الجهاز ====================
const githubTokenInput = $("#githubToken");
try { githubTokenInput.value = localStorage.getItem(LS_GITHUB_TOKEN) || ""; } catch (e) {}
githubTokenInput.addEventListener("input", () => {
  try {
    const value = githubTokenInput.value.trim();
    if (value) localStorage.setItem(LS_GITHUB_TOKEN, value);
    else localStorage.removeItem(LS_GITHUB_TOKEN);
  } catch (e) {
    setStatus("تعذر حفظ الرمز في هذا المتصفح. قد تكون مساحة التخزين غير متاحة.", "err");
  }
});
$("#clearGithubToken").addEventListener("click", () => {
  localStorage.removeItem(LS_GITHUB_TOKEN);
  githubTokenInput.value = "";
  setStatus("تم مسح الرمز المحفوظ من هذا الجهاز.", "ok");
});

// ==================== النشر المباشر إلى GitHub Pages ====================
$("#publishBtn").addEventListener("click", async () => {
  const token = $("#githubToken").value.trim();
  if (!token) return setStatus("أدخل رمز GitHub أولاً.", "err");
  const button = $("#publishBtn");
  button.disabled = true;
  try {
    const headers = {"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"};
    const repoUrl = "https://api.github.com/repos/alaqeela14/aamal-rajab-shaban-ramadan/contents/";
    const cleanData = JSON.parse(JSON.stringify(workingData));
    const monthly = {};
    ["rajab","shaban","ramadan"].forEach((key) => {
      monthly[key] = {};
      (cleanData[key].sections || []).forEach((section,index) => {
        if (section.reading) { monthly[key][String(index)] = section.reading; delete section.reading; }
      });
    });
    const encode = (value) => {
      const bytes = new TextEncoder().encode(value);
      let binary = "";
      for (let i=0;i<bytes.length;i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
      return btoa(binary);
    };
    const publishOne = async (path,content) => {
      const url=repoUrl+path;
      const get=await fetch(url+"?ref=main",{headers});
      const info=await get.json();
      if(!get.ok) throw new Error("تعذرت قراءة "+path+": "+(info.message||get.status));
      const put=await fetch(url,{method:"PUT",headers,body:JSON.stringify({message:"فصل نصوص القراءة حسب الأشهر",content:encode(content),sha:info.sha,branch:"main"})});
      const result=await put.json();
      if(!put.ok) throw new Error("تعذر نشر "+path+": "+(result.message||put.status));
    };
    const dataContent="const AUDIO_BASE = \"audio/\";\nconst SITE_SETTINGS = "+JSON.stringify(siteSettings,null,2)+";\n\nconst DATA = "+JSON.stringify(cleanData,null,2)+";\n";
    for(const key of ["rajab","shaban","ramadan"]){
      const variable=key.toUpperCase()+"_READINGS";
      const label=key==="rajab"?"رجب":key==="shaban"?"شعبان":"رمضان";
      const readingContent="// نصوص القراءة الخاصة بشهر "+label+"\nconst "+variable+" = "+JSON.stringify(monthly[key],null,2)+";\nObject.keys("+variable+").forEach((index)=>{\n  const section=DATA."+key+".sections[Number(index)];\n  if(section) section.reading="+variable+"[index];\n});\n";
      await publishOne("readings-"+key+".js",readingContent);
    }
    await publishOne("data.js",dataContent);
    localStorage.setItem(LS_DATA,JSON.stringify(workingData));
    renderDashboard();
    setStatus("تم نشر ملفات نصوص الأشهر الثلاثة والبيانات بنجاح.","ok");
  } catch(error) {
    setStatus("تعذر النشر: "+error.message+" — لم يُعلن اكتمال التحديث.","err");
  } finally { button.disabled=false; }
});
