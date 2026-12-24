import {writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import profiles from '../../src/platform/lab/activities.json' with {type:'json'};
const [id,dim,mode='dynamic']=process.argv.slice(2);
if(!/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*){1,3}$/.test(id)||!['2','3'].includes(dim)||
   !['dynamic','static'].includes(mode)||Object.hasOwn(profiles,id))
  throw Error('Usage: npm run lab:new -- math.geometry.unique-name 2 static  (new ID, dimension 2|3, dynamic|static)');
const dir=join('artifacts','drafts',id);
if(existsSync(dir))throw Error('Draft already exists');
mkdirSync(dir,{recursive:true});
const draft={id,name:'',dimension:Number(dim),family:'',level:'',source:'',goal:'',limit:'',question:'',transfer:'',prefix:'',
  exercise:{x:'',xUnit:'',y:'',yUnit:'',lo:null,hi:null,step:null,start:null,assumptions:''}};
const profile={contractVersion:'esbiko.science.v1',id,status:'proposal',modelVersion:'0.1.0',subject:'',
  levels:[],prerequisites:[],question:'',sources:[],assets:[]};
const reference=mode==='static'&&dim==='2'?'polygon':dim==='3'?'coulomb':'pendulum';
for(const [name,content] of Object.entries({'activity.json':draft,'science.json':profile})){
  writeFileSync(join(dir,name),JSON.stringify(content,null,2)+'\n',{flag:'wx'});
}
writeFileSync(join(dir,'README.md'),[
  '# '+id,'','Draft only. It fails validation until you supply measured evidence.',
  'Proposed clock policy: '+mode+'. Review time semantics in the model.',
  'Use science-contracts/profiles/'+reference+'.json as a structural example.',
  'Fill in the model binding, contract, exercise, reference points, entry and browser tests per docs/LAB_STANDARD.md.',
  'The generator does not register a page, alter legacy exceptions or publish anything.'
].join('\n')+'\n');
console.log(dir);
