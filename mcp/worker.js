const vec={type:'array',items:{type:'number'},minItems:3,maxItems:3};
const shape={enum:['Cube','Rounded Cube','UV Sphere','Ico Sphere','Cylinder','Cone','Torus','Plane','Circle','Capsule','Pyramid','Wedge','Grid','Sphere','Rounded box','Low-poly sphere','Triangle','Box']};
const pose={position:vec,rotation:vec,scale:vec};
const ease={enum:['linear','smooth','in','out','step','bounce','elastic','back']};
const key={type:'object',properties:{frame:{type:'integer',minimum:0,maximum:3600},...pose,ease},required:['frame']};
const color={type:'string',pattern:'^#[0-9a-fA-F]{6}$'};
const bone={enum:['Head','Torso','Left Arm','Right Arm','Left Leg','Right Leg']};
const properties={
action:{enum:['inspect','create','transform','material','keyframe','delete','rename','duplicate','parent','select','visibility','mesh','animate','mesh_edit','modifier','rig','timeline','world','clear_scene','undo','view','screenshot']},
kind:{enum:['mesh','light','camera','empty','rig'],description:'create: what to add (default mesh). rig = Roblox R6 character.'},
name:{type:'string',description:'Target object name (unique).'},names:{type:'array',items:{type:'string'},maxItems:500},new_name:{type:'string'},
shape,...pose,
color,emissive:color,emissive_strength:{type:'number',minimum:0,maximum:50},roughness:{type:'number',minimum:0,maximum:1},metalness:{type:'number',minimum:0,maximum:1},opacity:{type:'number',minimum:0,maximum:1},wireframe:{type:'boolean'},flat:{type:'boolean'},
light:{enum:['point','sun','spot']},type:{type:'string',description:'Light type for create kind=light, or modifier type.'},intensity:{type:'number',minimum:0},
parent:{type:'string',description:'parent: new parent name, empty string for scene root.'},keep_transform:{type:'boolean'},visible:{type:'boolean'},
frame:{type:'integer',minimum:0,maximum:3600},ease,keys:{type:'array',items:key,maxItems:3600},
operation:{enum:['mirror','inflate','subdivide','subsurf','array','solidify','smooth','displace','twist','taper','decimate','pose','key','preset','reset','create','add','remove','apply','clear']},
amount:{type:'number'},count:{type:'integer',minimum:1,maximum:30},axis:{enum:['x','y','z']},offset:vec,params:{type:'object',description:'Modifier parameters.'},
vertices:{type:'array',items:vec,maxItems:10000},faces:{type:'array',items:{type:'array',items:{type:'integer',minimum:0},minItems:3,maxItems:4},maxItems:20000},replace:{type:'boolean'},
rig:{type:'string',description:'Rig name (default: first R6 rig).'},bone,bones:{type:'object',description:'rig pose: {"Right Arm":{"rotation":[x,y,z]},...} rotations in radians, relative to rest.'},
preset:{enum:['T-Pose','Idle','Walk','Run','Jump','Wave','Dance','Sit','Punch']},
start:{type:'integer',minimum:0},end:{type:'integer',minimum:1,maximum:3600},fps:{type:'integer',minimum:1,maximum:120},play:{type:'boolean'},
background:color,ambient:{type:'number',minimum:0,maximum:5},shading:{enum:['wireframe','solid','material','rendered']},
direction:{enum:['front','back','left','right','top','bottom','camera','persp']},target:{type:'string'},frame_all:{type:'boolean'}};
const operation={type:'object',properties,required:['action']};
const tools=[{name:'scene_command',description:'Inspect or edit the open RuBlender scene (Blender-style editor). XYZ in meters, Y up, rotations in radians. Always inspect first. Actions: inspect, create (kind mesh|light|camera|empty|rig; rig adds a Roblox R6 character), transform, material, keyframe, animate (keys list), delete, rename, duplicate, parent, select, visibility, mesh (custom vertices + zero-based tri/quad faces), modifier (operation add|remove|apply|clear with type subsurf|mirror|array|solidify|smooth|displace|twist|taper|inflate|decimate), mesh_edit (legacy alias), rig (operation pose|key|preset|reset|create; bones map of R6 rotations), timeline (start,end,fps,frame,play), world (background, ambient, shading), view, clear_scene, undo, screenshot. Use scene_batch for multi-step builds.',inputSchema:operation},{name:'scene_batch',description:'Run up to 500 scene_command operations as one undoable transaction; failure rolls everything back. Plan dimensions, use consistent unique names, varied materials and modifiers (subsurf for smooth organic shapes). For animation create R6 rigs and key poses at several frames with action rig operation pose then key. Inspect first and screenshot afterward to verify.',inputSchema:{type:'object',properties:{operations:{type:'array',items:operation,minItems:1,maxItems:500}},required:['operations']}},{name:'scene_screenshot',description:'Capture the current viewport as a JPEG for visual review.',inputSchema:{type:'object',properties:{}}}];
// Deploy with a Durable Object binding named SESSIONS, class Session.
export class Session {
 constructor(ctx){this.ctx=ctx}
 async fetch(req){
 const u=new URL(req.url), s=this.ctx.storage;
 const j=async()=>req.json(), out=(x,status=200)=>Response.json(x,{status});
 if(u.pathname==='/setup'){const b=await j();if(await s.get('owner'))return out({},409);await s.put('owner',b.owner);return out({ok:true})}
 const owner=await s.get('owner');if(!owner)return out({error:'Unknown session'},404);
 if(u.pathname==='/poll'||u.pathname==='/resolve'||u.pathname==='/revoke'){if(req.headers.get('Authorization')!=='Bearer '+owner)return out({},403);if(u.pathname==='/poll')return out({pending:await s.get('pending')||null});if(u.pathname==='/revoke'){await s.deleteAll();return out({ok:true})}const b=await j();const p=await s.get('pending');if(!p||p.id!==b.id)return out({},409);await s.put('result:'+b.id,b.result);await s.delete('pending');return out({ok:true})}
 const b=await j(), reply=result=>out({jsonrpc:'2.0',id:b.id,result});
 if(b.id===undefined)return new Response(null,{status:202});
 if(b.method==='initialize')return reply({protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(b.params?.protocolVersion)?b.params.protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'RuBlender',version:'2.0'}});
 if(b.method==='ping')return reply({});
 if(b.method==='tools/list')return reply({tools});
 if(b.method==='tools/call'&&tools.some(t=>t.name===b.params?.name)){const id=crypto.randomUUID();const accepted=await s.transaction(async tx=>{const pending=await tx.get('pending');if(pending&&pending.expires>Date.now())return false;await tx.put('pending',{id,args:b.params.name==='scene_batch'?{action:'batch',operations:b.params.arguments?.operations}:b.params.name==='scene_screenshot'?{action:'screenshot'}:b.params.arguments||{},expires:Date.now()+25000});return true});if(!accepted)return reply({isError:true,content:[{type:'text',text:'Another request is pending'}]});for(let i=0;i<24;i++){await new Promise(r=>setTimeout(r,1000));const result=await s.get('result:'+id);if(result){await s.delete('result:'+id);return reply({content:result.type==='image'&&result.mimeType==='image/jpeg'&&typeof result.data==='string'?[{type:'image',mimeType:result.mimeType,data:result.data}]:[{type:'text',text:JSON.stringify(result)}],isError:!!result.error})}}await s.transaction(async tx=>{if((await tx.get('pending'))?.id===id)await tx.delete('pending')});return reply({isError:true,content:[{type:'text',text:'RuBlender did not respond in time; keep the editor open'}]})}
 return out({jsonrpc:'2.0',id:b.id,error:{code:-32601,message:'Method not found'}})
 }
}
export default {async fetch(req,env){const u=new URL(req.url),h={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, Authorization, MCP-Protocol-Version, Accept','Access-Control-Allow-Methods':'POST, GET, OPTIONS'};if(req.method==='OPTIONS')return new Response(null,{headers:h});let res;if(u.pathname==='/session'&&req.method==='POST'){const token=crypto.randomUUID()+crypto.randomUUID(),owner=crypto.randomUUID()+crypto.randomUUID();const stub=env.SESSIONS.get(env.SESSIONS.idFromName(token));await stub.fetch('https://internal/setup',{method:'POST',body:JSON.stringify({owner})});res=Response.json({token,owner,endpoint:u.origin+'/mcp/'+token})}else{const m=u.pathname.match(/^\/(mcp|poll|resolve|revoke)\/([a-f0-9-]{72})$/);if(!m)res=Response.json({name:'RuBlender',status:'online',pairing:'/session'});else if(req.method!=='POST')res=new Response(null,{status:405});else res=await env.SESSIONS.get(env.SESSIONS.idFromName(m[2])).fetch(new Request('https://internal/'+m[1],req))}const headers=new Headers(res.headers);Object.entries(h).forEach(([k,v])=>headers.set(k,v));return new Response(res.body,{status:res.status,headers})}};
