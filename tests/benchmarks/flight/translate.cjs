'use strict';
const fs=require('node:fs'),path=require('node:path'),translate=require('../mirror.cjs');
module.exports=translate;
if(require.main===module){
 for(const [name,data] of Object.entries(translate(fs.readFileSync(path.join(__dirname,'flight.trash'),'utf8'))))fs.writeFileSync(path.join(__dirname,name),data)
}
