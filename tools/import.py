from urllib.parse import unquote
"""Cross-check three private inputs. Only generate SQL outside version control."""
import hashlib,sys,json,openpyxl,fitz,pathlib,math
root=pathlib.Path(sys.argv[1])
files=[root/('Shopify-Fase-02.'+ext) for ext in ['json','xlsx','pdf']]
raw=json.loads(files[0].read_text());book=openpyxl.load_workbook(files[1],data_only=True)
pdf=fitz.open(files[2]);pages=[p.get_text() for p in pdf]
if not pages or 'Brasil' not in pages[0]: raise ValueError('PDF inesperado')
data=raw.pop('dados')
for k,n in zip(['Mercados','Nichos','Produtos','Concorrentes','Ofertas','Projeções'],[7,15,50,23,144,150]):
 if len(data[k])!=n:raise ValueError(k)
for k,a in data.items():
 sheet=book[k]
 if sheet.max_row-4!=len(a) or list(a[0])!=[c.value for c in sheet[4]]:raise ValueError(k)
 for i,row in enumerate(a,5):
  for j,v in enumerate(row.values(),1):
   b=sheet.cell(i,j).value
   if b==v or b=='Abrir fonte ↗' and unquote(sheet.cell(i,j).hyperlink.target)==unquote(v.split("#")[0]):continue
   if isinstance(v,(float,int)) and math.isclose(b,v,abs_tol=.00001):continue
   raise ValueError((k,i,j))
data['Origem']=[dict(arquivo=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),data=raw['data']) for f in files]
data['Relatório']=[{'Página':i+1,'Texto':s} for i,s in enumerate(pages)]
data['Notas']=[{'Seção':k,'Nota':v} for k,v in raw['notas'].items()]
def sql(s):return "'"+s.replace("'","''")+"'"
out=pathlib.Path('private');out.mkdir(exist_ok=True)
with (out/'import.sql').open('w') as f:
 for key,records in data.items():
  for i in range(0,len(records),75):
   value=json.dumps(records[i:i+75],ensure_ascii=False,separators=(',',':'))
   if len(value.encode())>95000:raise ValueError(key)
   print('INSERT OR REPLACE INTO records VALUES ('+sql('study/'+key+'/%04d'%i)+','+sql(value)+');',file=f)
print('Verificados',len(data),'grupos')
