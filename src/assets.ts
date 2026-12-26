export async function asset(path:string){
  const res=await fetch(new URL('./assets/'+path,location.href),{credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw new Error('无法下载音乐组件（'+res.status+'），请检查网络后重试。')
  return res
}
