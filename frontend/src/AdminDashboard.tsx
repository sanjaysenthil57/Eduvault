import React,{useCallback,useEffect,useMemo,useState}from'react';
import{Activity,Plus,Search,ShieldCheck,Trash2,Users,BriefcaseBusiness,UserCheck,UserX}from'lucide-react';
import AdminExtraModules from './AdminExtraModules';

import{API}from'./api';
type Row=Record<string,any>;
const sections=['Overview','User Management','Faculty Allocation','Scrutinizer Allocation','Notification Management','Settings'] as const;
const roles=['admin','staff','scooter','student'];
const isAllocationSection=(section:string)=>section==='Faculty Allocation'||section==='Scrutinizer Allocation';
const idOf=(value:any)=>typeof value==='object'&&value?String(value._id||value.id||''):String(value||'');
const roleName=(role:string)=>({admin:'Admin',staff:'Faculty',scooter:'Scrutinizer',student:'Student',hod:'HOD'}[role]||role);

export default function AdminDashboard({token,onToast,page,onNavigate}:{token:string;onToast:(m:string)=>void;page:string;onNavigate:(page:string)=>void}){
 const [section,setSection]=useState('Overview');
 const [rows,setRows]=useState<Row[]>([]);
 const [summary,setSummary]=useState<Row>({});
 const [query,setQuery]=useState('');
 const [filterRole,setFilterRole]=useState('all');
 const [busy,setBusy]=useState(false);
 const [editing,setEditing]=useState<Row|null>(null);
 const [modalOpen,setModalOpen]=useState(false);
 const [form,setForm]=useState<Row>({});
 const [people,setPeople]=useState<Row[]>([]);
 const [academicRecords,setAcademicRecords]=useState<Record<string,Row[]>>({});
 const [academicOptions,setAcademicOptions]=useState<Record<string,string[]>>({academicYears:[],semesters:[],departments:[],classes:[],subjects:[]});

 const request=async(url:string,init:RequestInit={})=>{
  let response:Response;
  try{response=await fetch(`${API}${url}`,{...init,headers:{Authorization:`Bearer ${token}`,...(init.body?{'Content-Type':'application/json'}:{}),...init.headers}});}
  catch{throw Error('Cannot connect to the EduVault API. Make sure the backend is running.');}
  const data=await response.json().catch(()=>({message:'The server returned an invalid response.'}));
  if(!response.ok)throw Error(data.message||`Request failed (${response.status})`);
  return data;
 };
 const loadAcademicOptions=useCallback(async()=>{
  const [users,departments,classes,semesters,subjects]=await Promise.all([request('/admin/users'),request('/admin/academic/department'),request('/admin/academic/class'),request('/admin/academic/semester'),request('/admin/academic/subject')]);
  const year=new Date().getFullYear();
  setPeople(users);
  setAcademicRecords({department:departments,class:classes,semester:semesters,subject:subjects});
  setAcademicOptions({
   academicYears:[...new Set([`${year-1}-${year}`,`${year}-${year+1}`,...departments,...classes,...semesters,...subjects].map((r:any)=>typeof r==='string'?r:r.academicYear).filter(Boolean))].sort().reverse(),
   departments:[...new Set(departments.map((r:Row)=>r.name).filter(Boolean))].sort(),
   classes:[...new Set(classes.map((r:Row)=>r.name).filter(Boolean))].sort(),
   semesters:[...new Set(semesters.map((r:Row)=>r.name).filter(Boolean))].sort((a,b)=>Number(a)-Number(b)),
   subjects:[...new Set(subjects.map((r:Row)=>r.name).filter(Boolean))].sort()
  });
 },[token]);
 const load=useCallback(async()=>{
  setBusy(true);
  try{
   if(section==='Overview'){setSummary(await request('/admin/summary'));setRows([]);}
   else if(section==='User Management'){setRows(await request('/admin/users'));}
   else if(isAllocationSection(section)){setRows(await request('/admin/academic/allocation'));await loadAcademicOptions();}
   else setRows([]);
  }catch(error){onToast(error instanceof Error?error.message:'Unable to load Admin data');}
  finally{setBusy(false);}
 },[section,loadAcademicOptions,onToast]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{if(sections.includes(page as any))setSection(page);},[page]);

 const closeModal=()=>{setModalOpen(false);setEditing(null);setForm({});};
 const open=(row:Row|null=null)=>{
  setEditing(row);setModalOpen(true);
  if(isAllocationSection(section)){
   const assignedFaculty=Array.isArray(row?.facultyIds)?row.facultyIds:row?.facultyId?[row.facultyId]:[];
   setForm(row?{...row,department:row.department||'MCA',className:section==='Faculty Allocation'?row.className:row.className||'*',facultyIds:assignedFaculty.map(idOf),facultyEntries:assignedFaculty.map((person:Row)=>({name:person.name||'',email:person.email||'',className:row.className||'',subject:row.subject||''})),scrutinizerId:idOf(row.scrutinizerId),scrutinizerName:row.scrutinizerId?.name||'',scrutinizerEmail:row.scrutinizerId?.email||''}:{academicYear:'',semester:'',department:'MCA',className:section==='Faculty Allocation'?'':'*',subject:'',facultyIds:[],facultyEntries:[{name:'',email:'',className:'',subject:''}],scrutinizerId:'',scrutinizerName:'',scrutinizerEmail:''});
  }
  else setForm(row?{...row,password:''}:{name:'',email:'',password:'',role:'student',department:'MCA',registerNumber:'',subject:''});
 };
 const save=async(event:React.FormEvent)=>{
  event.preventDefault();
  try{
   if(section==='User Management'){
    const payload={...form};if(!payload.password)delete payload.password;
    await request(editing?`/admin/users/${editing.id}`:'/admin/users',{method:editing?'PUT':'POST',body:JSON.stringify(payload)});
   }else{
    const findAccount=(allowedRoles:string[],label:string,email:string,name:string)=>{
     const person=people.find(item=>allowedRoles.includes(item.role)&&item.email?.trim().toLowerCase()===email.trim().toLowerCase());
     if(!name.trim()||!email.trim())throw Error(`Enter the ${label} name and email`);
     if(!person)throw Error(`No registered ${label} account matches ${email}`);
     if(person.name.trim().toLowerCase()!==name.trim().toLowerCase())throw Error(`The name does not match the account for ${email}`);
     return person;
    };
    if(section==='Faculty Allocation'){
     const entries=(form.facultyEntries||[]).filter((entry:Row)=>entry.name.trim()||entry.email.trim());
     if(!entries.length)throw Error('Enter at least one Faculty name and email');
     const grouped=new Map<string,{className:string;subject:string;facultyIds:string[]}>();
     for(const entry of entries){
      const person=findAccount(['staff'],'Faculty',entry.email,entry.name);
      const entryClass=String(entry.className||'').trim();
      const entrySubject=String(entry.subject||'').trim();
      if(!entryClass||!entrySubject)throw Error('Select a section and enter a subject for each faculty');
      const key=`${entryClass.toLowerCase()}:::${entrySubject.toLowerCase()}`;
      if(!grouped.has(key))grouped.set(key,{className:entryClass,subject:entrySubject,facultyIds:[]});
      const group=grouped.get(key)!;
      const id=String(person.id);
      if(!group.facultyIds.includes(id))group.facultyIds.push(id);
     }
     const groups=[...grouped.values()];
     for(let i=0;i<groups.length;i++){
      const g=groups[i];
      const payload={allocationType:'faculty',academicYear:form.academicYear,semester:form.semester,department:form.department||'MCA',className:g.className,subject:g.subject,facultyIds:g.facultyIds,scrutinizerId:String(form.scrutinizerId||'')};
      const isEditTarget=editing&&i===0;
      await request(isEditTarget?`/admin/academic/allocation/${editing._id}`:'/admin/academic/allocation',{method:isEditTarget?'PUT':'POST',body:JSON.stringify(payload)});
     }
    }else{
     const scrutinizerId=String(findAccount(['scooter','staff'],'Faculty or Scrutinizer',form.scrutinizerEmail||'',form.scrutinizerName||'').id);
     const payload={allocationType:'scrutinizer',academicYear:form.academicYear,semester:form.semester,department:form.department||'MCA',className:form.className||'*',subject:form.subject,facultyIds:Array.isArray(form.facultyIds)?form.facultyIds.map(String):[],scrutinizerId};
     await request(editing?`/admin/academic/allocation/${editing._id}`:'/admin/academic/allocation',{method:editing?'PUT':'POST',body:JSON.stringify(payload)});
    }
   }
   onToast(editing?'Changes saved':'Record created');closeModal();await load();
  }catch(error){onToast(error instanceof Error?error.message:'Unable to save');}
 };
 const remove=async(row:Row)=>{
  if(!window.confirm('Delete this record?'))return;
  try{await request(section==='User Management'?`/admin/users/${row.id}`:`/admin/academic/allocation/${row._id}`,{method:'DELETE'});onToast('Record deleted');await load();}
  catch(error){onToast(error instanceof Error?error.message:'Unable to delete');}
 };
 const setActive=async(row:Row)=>{
  try{await request(`/admin/users/${row.id}`,{method:'PUT',body:JSON.stringify({isActive:row.isActive===false})});onToast(row.isActive===false?'Account activated':'Account deactivated');await load();}
  catch(error){onToast(error instanceof Error?error.message:'Unable to update account status');}
 };
 const filtered=useMemo(()=>rows.filter(row=>{
  if(section==='Faculty Allocation'&&!((Array.isArray(row.facultyIds)&&row.facultyIds.length)||row.facultyId||(row.className&&row.className!=='*')))return false;
  if(section==='Scrutinizer Allocation'&&!(row.scrutinizerId||row.className==='*'))return false;
  return JSON.stringify(row).toLowerCase().includes(query.toLowerCase())&&(filterRole==='all'||row.role===filterRole);
 }),[rows,query,filterRole,section]);
 const faculty=people.filter(person=>person.role==='staff');
 const scrutinizers=people.filter(person=>person.role==='scooter'||person.role==='staff');
 const optionNames=(kind:string)=>{
  const matches=(row:Row)=>['academicYear','semester','department','className'].every(key=>!form[key]||!row[key]||String(row[key]).toLowerCase()===String(form[key]).toLowerCase());
  const names=(academicRecords[kind]||[]).filter(matches).map(row=>row.name).filter(Boolean);
  if(kind==='semester'&&!names.length)return academicOptions.semesters.length?academicOptions.semesters:['1','2','3','4','5','6'];
  if(kind==='class'&&!names.length)return ['A','B','C'];
  return [...new Set(names)].sort((a,b)=>kind==='semester'?Number(a)-Number(b):a.localeCompare(b));
 };
 const metricCards=[['Total Staff',summary.faculty,BriefcaseBusiness],['Total Scrutinizers',summary.scrutinizers,ShieldCheck],['Total Students',summary.students,Users]] as const;
 const allocationCard=(row:Row)=>{
  const assignedFaculty=Array.isArray(row.facultyIds)?row.facultyIds:[];
  return <div className="allocation-card" key={row._id}>
   <div className="allocation-card-head"><div><span className="allocation-subject">{row.subject}</span><small>{row.academicYear} · Semester {row.semester}</small></div><div className="admin-row-actions"><button className="outline" onClick={()=>open(row)}>Edit</button><button className="reject" onClick={()=>remove(row)}><Trash2 size={14}/>Delete</button></div></div>
   {section==='Faculty Allocation'&&<div className="allocation-meta"><span>Class / Section {/^([ABC])$/i.test(row.className)?`Section ${row.className}`:row.className}</span></div>}
   <div className="allocation-grid">
    {section==='Faculty Allocation'&&<div><b>Faculty Name</b>{assignedFaculty.length?<div className="faculty-chips">{assignedFaculty.map((person:Row)=><span key={idOf(person)}>{person.name||idOf(person)}</span>)}</div>:<small>Not assigned</small>}</div>}
    {section==='Scrutinizer Allocation'&&<div><b>Scrutinizer Name</b><span>{row.scrutinizerId?.name||'Not assigned'}</span>{row.scrutinizerId?.email&&<small>{row.scrutinizerId.email}</small>}</div>}
   </div>
  </div>;
 };

 return <section className="admin-dashboard">
  <div className="admin-heading"><div><span className="eyebrow">SYSTEM ADMINISTRATION</span><h1>{section}</h1><p>Manage EduVault users and academic allocations.</p></div>{!['Overview','Settings'].includes(section)&&<button className="primary" onClick={()=>open()}><Plus size={16}/>{section==='Faculty Allocation'?'Add Faculty Allocation':section==='Scrutinizer Allocation'?'Assign Scrutinizer':'Add User'}</button>}</div>
  <nav className="admin-tabs">{sections.map(label=><button key={label} className={section===label?'selected':''} onClick={()=>onNavigate(label)}>{label}</button>)}</nav>
  {section==='Overview'?<><div className="admin-metrics">{metricCards.map(([label,value,Icon])=><article className="stat" key={label}><span className="stat-icon blue"><Icon/></span><div><small>{label}</small><h2>{value??'0'}</h2></div></article>)}</div><p className="admin-note"><ShieldCheck size={16}/> Staff upload, Scrutinizers verify, and HOD retains final document approval.</p></>
   :section==='Settings'?<div className="resource admin-users"><h3>Admin settings</h3><p>Manage your profile and password from Settings. Use Sign out in the sidebar to end your session.</p></div>
   :section==='Notification Management'?<AdminExtraModules module={section} token={token} onToast={onToast}/>
   :<><div className="admin-tools"><div className="search"><Search/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={section==='Faculty Allocation'?'Search faculty...':section==='Scrutinizer Allocation'?'Search scrutinizer...':'Search users...'}/></div>{section==='User Management'&&<select aria-label="Filter users by role" value={filterRole} onChange={event=>setFilterRole(event.target.value)}><option value="all">All roles</option>{roles.map(role=><option key={role} value={role}>{roleName(role)}</option>)}</select>}<button className="outline" onClick={load}>Refresh</button></div>
    {isAllocationSection(section)?<div className="allocation-list"><h3>{busy?'Loading...':`${filtered.length} allocation${filtered.length===1?'':'s'}`}</h3>{filtered.map(allocationCard)}{!busy&&!filtered.length&&<p className="admin-empty">No allocations have been created yet.</p>}</div>
     :<div className="resource admin-users"><h3>{busy?'Loading...':`${filtered.length} user${filtered.length===1?'':'s'}`}</h3>{filtered.map(row=><div className="managed-user" key={row.id}><div><b>{row.name}</b><small>{row.email}</small><span className="managed-role">{roleName(row.role)} · Registered {row.createdAt?new Date(row.createdAt).toLocaleDateString():'date unavailable'} · {row.isActive===false?'Inactive':'Active'}</span></div><div className="admin-row-actions"><button className="outline" onClick={()=>open(row)}>Edit</button><button className="outline" onClick={()=>setActive(row)}>{row.isActive===false?<><UserCheck size={14}/>Activate</>:<><UserX size={14}/>Deactivate</>}</button><button className="reject" onClick={()=>remove(row)}><Trash2 size={14}/>Delete</button></div></div>)}{!busy&&!filtered.length&&<p>No matching users.</p>}</div>}
   </>}
  {modalOpen&&<div className="modal-back"><form className="modal admin-form allocation-form" onSubmit={save}><button type="button" className="close" onClick={closeModal}>×</button><h2>{editing?'Edit':section==='Scrutinizer Allocation'?'Assign':'Add'} {isAllocationSection(section)?section.replace(' Allocation','')+' Allocation':'User'}</h2>
   {section==='User Management'?<><label>Full name</label><input required value={form.name||''} onChange={event=>setForm({...form,name:event.target.value})}/><label>Email</label><input required type="email" pattern="[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}" title="Email ID must contain only lowercase letters and numbers (no capital letters)" value={form.email||''} onChange={event=>setForm({...form,email:event.target.value})}/><label>Role</label><select value={form.role||'student'} onChange={event=>setForm({...form,role:event.target.value})}>{roles.map(role=><option value={role} key={role}>{roleName(role)}</option>)}</select><label>{editing?'New password (optional)':'Temporary password (8+ characters)'}</label><input type="password" required={!editing} minLength={8} value={form.password||''} onChange={event=>setForm({...form,password:event.target.value})}/>{form.role==='student'&&<><label>Register number</label><input required value={form.registerNumber||''} onChange={event=>setForm({...form,registerNumber:event.target.value})}/></>}{form.role==='scooter'&&<><label>Assigned subject</label><input required value={form.subject||''} onChange={event=>setForm({...form,subject:event.target.value})}/></>}<label>Department</label><input value={form.department||''} onChange={event=>setForm({...form,department:event.target.value})}/></>
   :<><div className="allocation-form-grid"><div><label>Academic Year</label><select required value={form.academicYear||''} onChange={event=>setForm({...form,academicYear:event.target.value,semester:'',subject:''})}><option value="">Select academic year</option>{academicOptions.academicYears.map(value=><option key={value} value={value}>{value}</option>)}</select></div><div><label>Semester</label><select required value={form.semester||''} onChange={event=>setForm({...form,semester:event.target.value,subject:''})}><option value="">Select semester</option>{optionNames('semester').map(value=><option key={value} value={value}>{value}</option>)}</select></div></div>{section!=='Faculty Allocation'&&<><label>Subject Name</label><input required value={form.subject||''} onChange={event=>setForm({...form,subject:event.target.value})} placeholder="Enter subject name"/></>}
    {section==='Faculty Allocation'?<><datalist id="faculty-names">{faculty.map(person=><option key={person.id} value={person.name}/>)}</datalist><datalist id="faculty-emails">{faculty.map(person=><option key={person.id} value={person.email}/>)}</datalist>{(form.facultyEntries||[]).map((entry:Row,index:number)=><div key={index} style={{paddingTop:index>0?10:0,marginTop:index>0?10:0,borderTop:index>0?'1px solid #e2e8f0':'none'}}><label>Faculty Name</label><input required list="faculty-names" value={entry.name} onChange={event=>setForm({...form,facultyEntries:form.facultyEntries.map((item:Row,i:number)=>i===index?{...item,name:event.target.value}:item)})} placeholder="Enter faculty name"/><label>Faculty Email</label><input required type="email" pattern="[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}" title="Email ID must contain only lowercase letters and numbers (no capital letters)" list="faculty-emails" value={entry.email} onChange={event=>setForm({...form,facultyEntries:form.facultyEntries.map((item:Row,i:number)=>i===index?{...item,email:event.target.value}:item)})} placeholder="Enter faculty email"/><div className="allocation-form-grid"><div><label>Class Section</label><select required value={entry.className||''} onChange={event=>setForm({...form,facultyEntries:form.facultyEntries.map((item:Row,i:number)=>i===index?{...item,className:event.target.value}:item)})}><option value="">Select class / section</option>{optionNames('class').map(value=><option key={value} value={value}>{/^([ABC])$/i.test(value)?`Section ${value}`:value}</option>)}</select></div><div><label>Subject Name</label><input required value={entry.subject||''} onChange={event=>setForm({...form,facultyEntries:form.facultyEntries.map((item:Row,i:number)=>i===index?{...item,subject:event.target.value}:item)})} placeholder="Enter subject name"/></div></div>{(form.facultyEntries.length>1||index>0)&&<button type="button" className="reject" style={{marginTop:8}} onClick={()=>setForm({...form,facultyEntries:form.facultyEntries.filter((_item:Row,i:number)=>i!==index)})}>Remove Faculty</button>}</div>)}<button type="button" className="outline" onClick={()=>setForm({...form,facultyEntries:[...form.facultyEntries,{name:'',email:'',className:'',subject:''}]})}><Plus size={14}/>Add Faculty</button><p className="allocation-help">Enter the name, email, section, and subject for each Faculty account.</p></>:<><datalist id="scrutinizer-names">{scrutinizers.map(person=><option key={person.id} value={person.name}/>)}</datalist><datalist id="scrutinizer-emails">{scrutinizers.map(person=><option key={person.id} value={person.email}/>)}</datalist><label>Scrutinizer Name</label><input required list="scrutinizer-names" value={form.scrutinizerName||''} onChange={event=>setForm({...form,scrutinizerName:event.target.value})} placeholder="Enter scrutinizer name"/><label>Scrutinizer Email</label><input required type="email" pattern="[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}" title="Email ID must contain only lowercase letters and numbers (no capital letters)" list="scrutinizer-emails" value={form.scrutinizerEmail||''} onChange={event=>setForm({...form,scrutinizerEmail:event.target.value})} placeholder="Enter scrutinizer email"/><p className="allocation-help">Enter the name and email of a Faculty or Scrutinizer account. Assigning a Faculty changes their role to Scrutinizer.</p></>}
   </>}
   <button className="primary full">{editing?'Save Changes':section==='Scrutinizer Allocation'?'Assign Scrutinizer':section==='Faculty Allocation'?'Save Allocation':'Create User'}</button>
  </form></div>}
 </section>;
}
