import React,{useState}from'react';

const API='http://localhost:5000/api';
type ManagedUser={id:string;name:string;email:string;role:'staff'|'scooter';subject?:string};

export default function UserManagement({token,onToast}:{token:string;onToast:(message:string)=>void}){
  const[users,setUsers]=useState<ManagedUser[]>([]);
  const[subjectEdits,setSubjectEdits]=useState<Record<string,string>>({});

  const loadUsers=async()=>{
    try{
      const response=await fetch(`${API}/users/managed`,{headers:{Authorization:`Bearer ${token}`}});
      const data=await response.json();
      if(!response.ok)throw Error(data.message||'Unable to load managed accounts');
      setUsers(data);
    }catch(error){
      onToast(error instanceof Error?error.message:'Unable to load managed accounts');
    }
  };

  React.useEffect(()=>{loadUsers()},[token]);

  const updateSubject=async(user:ManagedUser)=>{
    const updatedSubject=subjectEdits[user.id]??user.subject??'';
    try{
      const response=await fetch(`${API}/users/managed/${user.id}`,{
        method:'PUT',
        headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
        body:JSON.stringify({subject:updatedSubject})
      });
      const data=await response.json();
      if(!response.ok)throw Error(data.message||'Unable to update subject assignment');
      setUsers(current=>current.map(item=>item.id===user.id?data:item));
      setSubjectEdits(current=>({...current,[user.id]:data.subject||''}));
      onToast('Scrutinize subject assignment updated');
    }catch(error){
      onToast(error instanceof Error?error.message:'Unable to update subject assignment');
    }
  };

  return <section className="user-management">
    <div className="content-head"><div><h2>Staff & Scrutinize accounts</h2><p>Staff and Scrutinize users create their own accounts. Each subject can have one Scrutinize reviewer.</p></div></div>
    <div className="admin-layout single-column">
      <div className="resource admin-users">
        <h3>Registered accounts</h3>
        {users.length===0?<p>No Staff or Scrutinize accounts have registered yet.</p>:users.map(user=><div className="managed-user" key={user.id}>
          <div><b>{user.name}</b><small>{user.email}</small><span className="managed-role">{user.role==='scooter'?'Scrutinize Reviewer':'Staff'}</span></div>
          {user.role==='scooter'&&<div className="subject-assignment"><input aria-label={`Subject for ${user.name}`} value={subjectEdits[user.id]??user.subject??''} onChange={event=>setSubjectEdits(current=>({...current,[user.id]:event.target.value}))} placeholder="Unassigned subject"/><button className="outline" type="button" onClick={()=>updateSubject(user)}>Save subject</button></div>}
        </div>)}
      </div>
    </div>
  </section>;
}
