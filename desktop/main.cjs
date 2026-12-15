const {app,BrowserWindow,shell}=require('electron');
const path=require('node:path');
function open(){const win=new BrowserWindow({width:1440,height:900,minWidth:640,minHeight:480,autoHideMenuBar:true,title:'RuBlender: RMST',icon:path.join(__dirname,'../resources/icon.png'),webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))shell.openExternal(url);return {action:'deny'}});win.loadFile(path.join(__dirname,'../dist/index.html'));}
app.whenReady().then(()=>{open();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)open()})});app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
