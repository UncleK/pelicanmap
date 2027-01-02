export const LANGS = ['zh-CN','en','ru','pt-BR'];
export const LANGUAGE_NAMES = ['简体中文','English','Русский','Português (Brasil)'];
const dictionary = Object.fromEntries(`
readAtlas|阅读馆藏概览|Read the archive overview|Обзор коллекции|Ler a visão geral do acervo
title|演进立方体|Evolution cube|Куб эволюции|Cubo de evolução
frame|整帧边缘|Frame edges|Контуры кадра|Bordas do quadro
orientation|展开或收起坐标指引|Show or hide axis key|Показать или скрыть оси|Mostrar ou ocultar eixos
sliceAction|选择切片|Select slices|Выбрать срезы|Selecionar cortes
evolution|作品演进|Evolution|Эволюция|Evolução
formats|媒介演进|Media|Форматы|Mídias
models|型号演进|Models|Модели|Modelos
settings|思考档位|Reasoning levels|Уровни рассуждения|Níveis de raciocínio
technology|技术演进|Techniques|Технологии|Tecnologias
workflow|创作方式|Workflow|Процесс|Processo
deployment|权重与量化|Weights|Веса и квантизация|Pesos e quantização
keep|设为样本|Use as sample|Сделать примером|Usar como amostra
restore|恢复样本|Restore sample|Сбросить выбор|Restaurar amostra
summary|统计口径|Coverage|Охват|Cobertura
cohort|全部样本|All works|Все работы|Acervo
included|符合本预设|In this preset|В подборке|Neste cubo
selected|切片选中|Selected|Выбрано|Selecionadas
displayed|本页展示|Shown here|На странице|Nesta página
unknownAxis|选中轴值未知|Unknown axis values|Без значения оси|Eixo sem valor
noPoints|缺少轮廓|Missing contours|Без контуров|Sem contorno
cleared|已移除不适用的切片|Inapplicable slices removed|Сняты несовместимые срезы|Cortes incompatíveis removidos
reportedTech|技术仅计有文件或来源证据的作品，标注“自述”的沿用来源说法。|Includes file or source evidence only. Reported labels are source claims.|Только данные файлов или источников. Заявленные методы не проверялись отдельно.|Somente evidências de arquivo ou fonte. As indicações relatadas vêm da fonte.
modelNote|先选家族。排除来源未核实、简称、身份冲突等标签。月份取记录日期。|Pick a family. Unverified sources, short and conflicting labels are excluded. Months use record dates.|Выберите семейство. Исключены непроверенные источники, краткие и спорные метки. Месяцы по дате записи.|Escolha uma família. Fontes não verificadas, rótulos curtos ou conflitantes são excluídos. Meses do registro.
deploymentNote|仅含有权重或量化记录的作品。标签沿用原文。|Only works with reported weight precision or quantization. Labels as recorded.|Только работы с данными о точности весов или квантизации. Сохранены исходные метки.|Somente obras com precisão de pesos ou quantização registrada. Rótulos originais.
svg-file|SVG 文件|SVG file|Файл SVG|Arquivo SVG
html-svg|HTML 内嵌 SVG|Inline SVG|Встроенный SVG|SVG embutido
threejs|Three.js|Three.js|Three.js|Three.js
blender|Blender|Blender|Blender|Blender
sdf|SDF|SDF|SDF|SDF
threejs-reported|Three.js（自述）|Three.js (reported)|Three.js (заявлено)|Three.js (relatado)
pov-ray-reported|POV-Ray（自述）|POV-Ray (reported)|POV-Ray (заявлено)|POV-Ray (relatado)
after-effects-reported|After Effects（自述）|After Effects (reported)|After Effects (заявлено)|After Effects (relatado)
custom|自定义坐标|Custom axes|Свои оси|Eixos personalizados
family|模型家族|Family|Семейство|Família
scope|题目类别|Prompt type|Задание|Tipo de tarefa
collection|全部馆藏|All works|Весь архив|Todo o acervo
standard|常规题|Standard|Основные|Padrão
derivative|衍生题|Variations|Вариации|Variações
collectionNote|全部馆藏含常规题和衍生题。比较同一题请选常规题。选择全部馆藏可清除筛选，回到跨年总览。|All works includes the original prompt and variations. Use Standard for like-for-like comparisons. All works clears filters and restores the overview.|Архив включает основную задачу и вариации. Для сравнения выберите основные работы. «Весь архив» сбросит фильтры.|O acervo inclui a tarefa padrão e variações. Escolha Padrão para comparar a mesma tarefa. Todo o acervo limpa os filtros.
form|作品形态|Form|Форма|Forma
medium|媒介|Medium|Формат|Mídia
q|记录季度|Quarter|Квартал|Trimestre
month|记录月份|Month|Месяц|Mês
group|型号组|Model group|Группа моделей|Grupo de modelos
effort|来源档位|Reported level|Уровень в источнике|Nível informado
turn|生成轮次|Turns|Итерации|Rodadas
tech|技术证据|Technology|Технология|Tecnologia
state|档位证据|Level evidence|Данные об уровне|Evidência do nível
method|对齐依据|Alignment|Совмещение|Alinhamento
motionType|预览类型|Preview|Просмотр|Prévia
groupNote|按作品数量分页，点选型号可跨页对照。|Paged by work count. Choose models across pages.|По числу работ. Выбирайте модели с разных страниц.|Por número de obras. Selecione modelos em várias páginas.
settingNote|仅含有多个明确来源档位的型号组。档位原词只在同型号内对照。|Only groups with multiple reported levels. Compare labels within one model.|Только группы с несколькими указанными уровнями. Сравнивайте в рамках одной модели.|Somente grupos com vários níveis informados. Compare rótulos dentro de um modelo.
static|静态|Static|Статика|Estática
motion|动态|Motion|Движение|Movimento
3d-game|3D / 游戏|3D / Games|3D / Игры|3D / Jogos
svg|SVG|SVG|SVG|SVG
3d|三维|3D|3D|3D
game|游戏|Game|Игра|Jogo
animation|动画|Animation|Анимация|Animação
video|视频|Video|Видео|Vídeo
image|图像|Image|Изображение|Imagem
iframe|网页演示|Web demo|Веб-демо|Demo web
still|静帧|Still|Кадр|Quadro
wheels|双轮定位|Wheel pair|По колёсам|Pelas rodas
bounds|主体定位|Subject bounds|По контуру|Pelo contorno
preview|仅预览|Preview only|Только кадр|Só prévia
source-level|来源明示|Reported|По источнику|Informado
archived-level|归档标签|Archive label|Метка архива|Rótulo do acervo
mode-only|仅模式|Mode only|Только режим|Só modo
requested-only|仅请求|Requested only|Только запрос|Só pedido
interface-only|仅界面|Interface only|Только интерфейс|Só interface
budget-only|仅预算|Budget only|Только бюджет|Só orçamento
default|默认|Default|По умолчанию|Padrão
ambiguous|存疑|Unclear|Спорно|Incerto
unknown|未记录|Unknown|Нет данных|Sem registro
unreported|无明确档位|No reported level|Уровень не указан|Sem nível informado
single-turn|单轮|One turn|Один шаг|Uma rodada
multi-turn|多轮|Multiple turns|Несколько шагов|Várias rodadas
single-prompt-protocol|单提示协议|Single prompt protocol|Один промпт|Protocolo de um prompt
free|自由 3D|Free 3D|3D|3D livre
field|全景|Immersive|Панорама|Panorama
allFamilies|全家族|All families|Все семейства|Todas as famílias
compactFamilies|全家族|Families|Семьи|Famílias
compactOther|待归类|Unsorted|Без группы|Sem grupo
pickFamily|自选 {n} 组|{n} selected|Выбрано · {n}|{n} grupos
poolNote|本时段有 {n} 个具名家族，另有 {m} 件待归类。家族较多时，总览按作品数单列前七个。自选家族逐个展示，每页最多 10 个。|{n} named families and {m} unclassified works. In a large overview the seven largest families appear separately. Your own selections are always separate, up to 10 per page.|За период — {n} семейств, {m} работ без семейства. В большом обзоре отдельно показаны семь крупнейших семейств. Выбранные вручную показаны по отдельности, до 10 на странице.|Há {n} famílias identificadas e {m} obras sem classificação. Em grupos grandes, a visão geral destaca as sete maiores famílias. As que você escolher aparecem separadas, até 10 por página.
year|年份|Year|Год|Ano
shortYear|年份|Year|Год|Ano
allYears|全部年份|All years|Все годы|Todos os anos
enterYear|进入 {y} 年 · 按季度看|Open {y} by quarter|Открыть {y} по кварталам|Ver {y} por trimestre
yearNote|在作品演进中，Z 轴下旧上新。点年份进入该年的季度，点“全部年份”退出。多选年份可跨年对照。俯视图把所选时间层合并到同一格。|In Evolution, newer years sit higher. Select one year for quarters or several years to compare. All years returns to the overview. The top view combines selected time layers.|В режиме эволюции новые годы выше. Откройте год для кварталов или выберите несколько лет для сравнения. «Все годы» вернёт обзор. Вид сверху совмещает выбранные слои.|Na evolução, os anos recentes ficam acima. Selecione um ano para ver os trimestres ou vários para comparar. «Todos os anos» volta à visão geral. O topo sobrepõe as camadas de tempo.
staticSource|原文件有动画标记，未观察到连续变化，显示存档帧。|Animation markup without visible motion. Showing the archived frame.|Разметка анимации без видимого движения. Показан сохранённый кадр.|Marcação de animação sem movimento visível. Exibindo o quadro do acervo.
allNote|常规题按作品记录日排列，可能是来源公开日期。数量代表馆藏覆盖，不能衡量模型能力。衍生题另计。|Standard works by archive date, sometimes the publication date. Counts show coverage. Derivative prompts are separate.|Основные работы по дате записи, иногда публикации. Числа отражают охват архива. Вариации задачи учитываются отдельно.|Obras da tarefa padrão pela data de registro, por vezes de publicação. Os números indicam cobertura. Variações são contadas separadamente.
tail|另 {n} 家族|{n} more|Ещё {n}|Outras {n}
Other|待归类|Unclassified|Без категории|Sem categoria
chooseSet|自选家族|Choose families|Свой выбор|Escolher famílias
loadPool|读取其余作品…|Loading more works…|Загрузка работ…|Carregando obras…
grid|结构|Structure|Структура|Estrutura
mosaic|作品墙|All images|Мозаика|Mosaico
single|单幅|Sample|Пример|Amostra
cruise|漫游|Drift|Облёт|Passeio
freeze|暂停|Pause|Пауза|Pausar
screen|同期轮播|Play by period|По периодам|Por período
projection|继续|Resume|Продолжить|Retomar
period|当前时段|Period|Период|Período
monthIndex|第 {i} 月|Month {i}|Месяц {i}|Mês {i}
rate|切换速度|Change speed|Скорость|Velocidade
spaceKey|空格键|Space|Пробел|Espaço
slides|轮播|Slideshow|Слайды|Apresentação
scrub|按日期浏览作品|Browse by date|По датам|Navegar por data
lockRef|锁为参照|Pin reference|Зафиксировать|Fixar referência
releaseRef|取消对照|Unpin|Снять|Desafixar
split|拖动比较两件作品|Drag to compare|Сдвиньте для сравнения|Arraste para comparar
screenNote|作品墙点“同期轮播”，跨年按同一季度、单年按季度内同一个月放映，俯视按实际时间依次放映。暗格表示当期无作品。点开单件可调速轮播，也可锁为参照、拖动分界线对照。倍速不改变原作。|Use Play by period to match quarters across years or months within quarters. Top view advances by date. Dim cells have no match. Open a work for a slideshow or pin a reference and drag to compare. Speed never changes original media.|Показ по периодам сопоставляет кварталы разных лет или месяцы квартала. Вид сверху идёт по датам. В тёмных ячейках нет работ за период. Откройте работу, закрепите образец и сдвигайте границу. Скорость оригинала не меняется.|Compare trimestres entre anos ou meses de um trimestre. No topo, a ordem é cronológica. Células escuras não têm obras no período. Abra uma obra, fixe a referência e arraste para comparar. A velocidade do original não muda.
fieldNote|全景展示选区内的每件作品。近处和远处可相互遮挡，转动、缩放或切换作品墙逐一查看。|Each work has one location in the panorama. Orbit or zoom to reveal other layers, or use the mosaic to see all works.|В панораме каждой работе отведено своё место. Вращайте, меняйте масштаб или откройте мозаику.|Cada obra ocupa um lugar no panorama. Gire, amplie ou abra o mosaico para ver todas.
front|正视|Front|Спереди|Frente
side|侧视|Side|Сбоку|Lado
top|俯视|Top|Сверху|Topo
views|视角|View|Вид|Vista
count|{n} 件|{n} works|Работы · {n}|{n} obras
amount|{n} 件|{n} works|{n} раб.|{n} obras
one|1 件|1 work|1 работа|1 obra
all|全部|All|Все|Tudo
any|不限|Any|Любые|Todos
choose|切换立方体|Switch cube|Сменить куб|Trocar cubo
apply|应用|Apply|Применить|Aplicar
clear|清除切片|Clear slices|Снять срезы|Limpar cortes
page|第 {i} / {n} 页|Page {i} / {n}|Страница {i} / {n}|Página {i} / {n}
slice|切片|Slice|Срез|Corte
multi|可多选|Multiple selection|Можно выбрать несколько|Seleção múltipla
search|搜索型号或标签|Find a model or label|Модель или метка|Buscar modelo ou rótulo
rotate|拖动旋转|Drag to rotate|Вращайте мышью|Arraste para girar
zoom|滚轮缩放|Scroll to zoom|Колесо — масштаб|Role para ampliar
click|点格看原作|Select a cell|Нажмите на ячейку|Toque na célula
zin|放大|Zoom in|Увеличить|Ampliar
zout|缩小|Zoom out|Уменьшить|Reduzir
reset|恢复视角|Reset view|Сбросить вид|Restaurar vista
fullscreen|全屏|Full screen|Во весь экран|Tela cheia
language|语言|Language|Язык|Idioma
guide|阅读说明|How to read|Как читать|Como ler
points|粒子|Particles|Частицы|Partículas
photos|原作|Originals|Работы|Originais
register|主体对齐|Align subjects|Совместить|Alinhar
raw|原始构图|Original framing|Исходный кадр|Quadro original
outline|轮廓|Outline|Контур|Contorno
highlight|样本轮廓|Sample outline|Контур примера|Contorno da amostra
quarters|时间构成|Time mix|Периоды|Períodos
shortX|家族|Family|Семья|Família
shortY|形态|Form|Вид|Forma
shortZ|季度|Quarter|Квартал|Trim.
equal|等权叠加|Equal weights|Равный вес|Pesos iguais
light|粒子亮度|Particle intensity|Яркость частиц|Brilho das partículas
layer|叠加方式|Overlay options|Наложение|Sobreposição
empty|此切片没有作品|No works in this slice|В этом срезе нет работ|Nenhuma obra neste corte
hole|无作品|Empty|Пусто|Vazio
cancel|取消|Cancel|Отмена|Cancelar
close|关闭|Close|Закрыть|Fechar
prev|上一件|Previous work|Предыдущая работа|Obra anterior
next|下一件|Next work|Следующая работа|Próxima obra
source|原始来源|Source|Источник|Fonte
archive|馆藏详情|Archive record|Запись архива|Ver no acervo
author|来源署名|Credit|Авторство|Crédito
model|来源型号|Model label|Метка модели|Modelo informado
reported|记录日期|Record date|Дата записи|Data do registro
setting|档位记录|Reasoning level|Уровень|Nível
history|原始标签|Original tag|Исходная метка|Rótulo original
sourceUnverified|来源未核实|Source unverified|Источник не проверен|Fonte não verificada
uncertain|型号存疑|Uncertain model|Модель под вопросом|Modelo incerto
short-label|型号简称|Short model label|Сокращённое имя|Nome abreviado
conflicting-labels|来源标注冲突|Conflicting labels|Метки противоречат|Rótulos conflitantes
distilled-label|蒸馏标注|Distillation label|Метка дистилляции|Indicação de destilação
quant|量化|Quantization|Квантование|Quantização
sample|代表作|Example|Пример|Exemplo
loading|读取轮廓点…|Loading contours…|Загрузка контуров…|Carregando contornos…
retry|重试|Retry|Повторить|Tentar novamente
error|数据读取失败|Data unavailable|Данные недоступны|Dados indisponíveis
unavailable|动态不可用，已显示存档预览|Motion unavailable. Showing the still.|Движение недоступно. Показан кадр.|Movimento indisponível. Exibindo quadro.
play|播放原动态|Play original|Воспроизвести|Reproduzir original
pause|暂停动态|Pause motion|Остановить|Pausar
offline|离线版保留静帧和粒子，动态请打开馆藏详情。|Offline edition includes stills and particles. Open the archive for motion.|Локально доступны кадры и частицы. Анимация есть в архиве.|A versão offline inclui quadros e partículas. Abra o acervo para ver animações.
totalDots|{n} 个轮廓点|{n} edge samples|Точек контура · {n}|{n} pontos de contorno
covered|{n} 件参与叠加|{n} works layered|Наложено работ · {n}|{n} obras sobrepostas
owner|作品归原作者 · 模型标注未独立认证|Creator-owned works · Unverified model labels|Права у авторов · Модели без независимой проверки|Direitos dos criadores · Modelos sem verificação independente
viewNote|拖动旋转，滚轮或双指缩放，按住 Shift 拖动可平移。靠近正交方向松手可吸附。点坐标名称取单层，底部 X、Y、Z 可多选。点格子查看其中所有原作。|Drag to orbit, scroll or pinch to zoom, Shift-drag to pan. Release near an axis to snap. Click an axis label for one slice or select several below. Open a cell to browse its works.|Вращайте мышью, меняйте масштаб колёсиком или жестом, сдвигайте с Shift. Отпустите у оси для привязки. Выберите метку оси или несколько слоёв внизу. Ячейка открывает работы.|Arraste para girar, role ou pince para ampliar e use Shift para mover. Solte perto do eixo para encaixar. Escolha um rótulo ou várias camadas abaixo. Abra a célula para ver as obras.
dotNote|正视合并 Y，侧视合并 X，俯视合并 Z，每格独立叠加。粒子取自真实预览帧的可见边缘，跨年时按年份着色，进入单年后按季度着色。按双轮或主体对齐，未补画缺失部分。亮度反映重合密度。|Front collapses Y, side X and top Z. Each cell layers real preview edges colored by year, or by quarter within a year. Alignment uses wheels or subject bounds. Missing lines stay missing. Brightness reflects density.|Спереди объединяется Y, сбоку X, сверху Z. В ячейке наложены контуры кадров с цветом года или квартала внутри года, совмещённые по колёсам или объекту. Линии не дорисованы. Яркость отражает плотность.|Frente agrupa Y, lado X e topo Z. Cada célula sobrepõe bordas reais coloridas por ano ou, dentro dele, por trimestre, alinhadas pelas rodas ou pelo objeto. Partes ausentes continuam ausentes. O brilho reflete a densidade.
weightNote|等权模式下每件总权重相同。突出模式额外点亮一件真实样本，可在格内核对编号。拼版可能只取其中一幅，完整预览保留。|Each work has the same weight in equal mode. Highlight emphasizes one identified example. A composite may use one region. Its full preview remains available.|В равном режиме веса работ одинаковы. Подсветка усиливает один указанный пример. Для коллажа возможен фрагмент. Полный кадр сохранён.|No modo igual, cada obra tem o mesmo peso. O destaque realça um exemplo identificado. Uma montagem pode usar só uma região. A prévia completa continua disponível.
detailNote|按 ← → 翻看，Esc 返回|← → to browse · Esc to return|← → листать · Esc назад|← → navegar · Esc voltar
`.trim().split('\n').map(line=>{const [key,...text]=line.split('|');return [key,text]}));
let lang=0;
export function changeLanguage(code){
  lang=Math.max(0,LANGS.indexOf(code));
  document.documentElement.lang=LANGS[lang];

}
export const language=()=>LANGS[lang];
export function t(key,variables={}){
  const value=dictionary[key]?.[lang] ?? String(key);
  return value.replace(/\{(\w+)\}/g,(_,k)=>variables[k]??'');
}
export const num=n=>n.toLocaleString(LANGS[lang]);
export const amount=n=>n===1?t('one'):t('amount',{n:num(n)});
