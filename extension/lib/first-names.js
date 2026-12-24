/*
 * Word lists R.O.S.E. Shield uses to guess at names that aren't on the visitor's own list
 * (engine.js, the "guessed name" check). Copied to extension/lib by extension/copy-shared.py.
 * Edit it here, then run that script.
 *   ROSE_FIRST_NAMES   common first names, from many countries (0.5.0; Canada and the US before that)
 *   ROSE_SURNAMES      common surnames that aren't also everyday words
 *   ROSE_NOT_ALONE     first names that are also places, brands or words: only asked about with more to go on
 *   ROSE_COMMON_WORDS  everyday words, so "I'm tired" or "Thanks Team" is never taken for a name
 *
 * Written by hand (the user chose no downloads, so no government name data is used).
 * It covers common names across ages and backgrounds, but it is far from complete.
 *
 * Left out on purpose: first names that are also everyday words or months, which would make
 * Shield ask about ordinary text (April, May, June, August, Will, Grace, Hope, Faith, Joy,
 * Art, Rose, Summer, Dawn, Autumn, Destiny, Harmony, Chase, Hunter, Royal, King, Major, Paris).
 *
 * Lower case. A name with accents is listed with and without them.
 */
window.ROSE_FIRST_NAMES = new Set((
  // Added in 0.6.0, from many countries
  'kev jimbo wes gaz baz seren ilinca terje torbjorn øystein oystein håkon aili paivi gösta gosta ' +
  'wilber wilmer rigoberto eusebio evaristo efrain efraín abelardo anselmo agnieszka eliška eliska ' +
  'bohumil ladislav nneka kelechi amaka serwaa prossy nakato mekdes almaz haile dawit yonas pushpa ' +
  'vijaya fatiha yacine mekki hicham zineb houda soumaya turki bandar majed sultan hessa waleed ' +
  'ahmet hüseyin huseyin efe kaan volkan tuğba tugba michiko seoyeon haeun weiwei lihua jianhua ' +
  'oceane beryl mavis enid hyacinth percival shanique lakeisha ' +
  // Women's names
  'aaliyah abby abigail ada adriana adrienne agnes aileen aimee aisha alana alanna alberta alexa ' +
  'alexandra alexandria alexis alice alicia alina alisha alison allison alma alyssa amanda amelia amina ' +
  'amira amy ana anastasia andrea angela angelica angelina angie anita anjali ann anna annabelle anne ' +
  'annette annie antoinette ariana arianna ashlee ashley audrey aurora ava avery barbara beatrice becky ' +
  'belinda bella bernadette bernice beth bethany betty beverly bianca bonnie brandi brandy brenda ' +
  'brianna bridget brittany brooke caitlin camila camille candace cara carla carly carmen carol ' +
  'caroline carolyn carrie cassandra catherine cathy cecilia celeste celine céline chantal charlene ' +
  'charlotte chelsea cheryl chloe chloé christina christine cindy claire clara claudia colleen connie ' +
  'constance consuelo courtney cristina cynthia daniela danielle daphne darlene deanna debbie deborah ' +
  'debra deepa delia denise diana diane dianne dolores donna doris dorothy edith eileen elaine eleanor ' +
  'elena eliza elizabeth ella ellen ellie eloise elsa emilia emily emma erica erika erin esperanza ' +
  'esther eva evelyn fatima felicia fernanda fiona florence frances francine gabriela gabrielle gail ' +
  'genevieve geneviève georgia geraldine gina gisele giselle gladys gloria guadalupe gurpreet gwen ' +
  'hailey haley hana hannah harper harpreet hayley heather heidi helen helena hilary hillary ida irene ' +
  'isabel isabella isabelle jacqueline jada jamie jane janet janice jaspreet jeanette jeanne jenna ' +
  'jennifer jenny jessica jill jillian joan joanna joanne jocelyn josee josée josephine joyce judith ' +
  'judy julia julie juliette kaitlyn karen kari karina kate katelyn katherine kathleen kathryn kathy ' +
  'katie katrina kavya kayla keiko keira kelsey kendra kimberly kristen kristin kristina krystal kylie ' +
  'laura lauren laurie layla leah leila lena leticia lillian linda lindsay lindsey lisa lois loretta ' +
  'lorraine louise lucia lucille lucy lupe lydia lynn mackenzie madeleine madeline madison maggie ' +
  'mandy manon manpreet marcia margaret maria mariah marie marilyn marion marisol marjorie marlene ' +
  'martha mary maryam maureen maya meera megan meghan mei melanie melissa meredith mia michelle ' +
  'mildred mila miranda miriam molly monica monique nadia nancy naomi natalia natalie natasha ' +
  'nathalie neha nicole nina nora norma olivia paige pamela patricia paula pauline peggy penelope ' +
  'phyllis pooja priscilla priya rachel rebecca regina renee renée rhonda rita roberta rosa rosalie ' +
  'rosario rosemary roxanne ruth sabrina sadie sakura samantha sandra sara sarah savannah shannon ' +
  'sharon sheila shelby shelley sherry shirley sierra simone simran sofia sophia sophie stacey stacy ' +
  'stella stephanie sunita susan suzanne sylvia sylvie tamara tammy tanya tara teresa theresa tiffany ' +
  'tina tracy valentina valerie vanessa vera veronica vicki victoria virginia vivian wanda wendy ' +
  'whitney ximena yesenia yuki yvonne zoe zoë zoey ' +
  // Men's names
  'aaron abdul abdullah adam adrian ahmad ahmed aidan alan albert alberto alejandro alfred ali allan ' +
  'alvin amir amit andre andré andrew andy angelo anil anthony antonio arjun arnold arthur arun ashok ' +
  'austin barry ben benjamin benoit benoît bernard bilal billy blake bob bobby brad bradley brandon ' +
  'brendan brent brett brian bruce bryan byron caleb calvin carl carlos carter cecil chad charles ' +
  'charlie chidi chris christopher clarence claude clayton clifford clinton cody colin connor craig ' +
  'curtis dale dan daniel danny darren darryl dave david dean deepak dennis derek desmond diego ' +
  'dominic don donald doug douglas duane dustin dwayne dylan earl eddie edgar eduardo edward edwin eli ' +
  'elijah elliott emeka emmanuel enrique eric erik ethan eugene evan faisal felix fernando floyd ' +
  'francis francisco francois françois frank franklin fred frederick gabriel gareth garry gary gavin ' +
  'geoffrey george gerald gilbert glen glenn gordon graham grant greg gregory guillaume gurdeep guy ' +
  'hamza harjit harold harrison harry harvey hassan hector henry herbert hiroshi howard hugh hugo ian ' +
  'imran isaac ivan jack jackson jacob jake jamal james jared jason jaswinder javier jay jeff jeffrey ' +
  'jeremy jerome jerry jesse jesus jim jimmy joe joel john johnny jon jonathan jorge jose josé joseph ' +
  'josh joshua juan julian julien justin karim karl keith ken kenji kenneth kevin kofi kuldeep kwame ' +
  'kyle lance larry lawrence leo leon leonard leroy lewis liam lloyd logan lorne louis luc lucas luis ' +
  'luke malcolm manjit manuel marc marcel marco marcus mario mark martin marvin mason mateo mathieu ' +
  'matthew maurice max maxime melvin michael michel miguel mike mitchell mohamed mohammad mohammed ' +
  'muhammad nathan nathaniel neil nicholas nick nicolas noah norman oliver omar oscar owen patrick paul ' +
  'pedro peter philip philippe phillip pierre rafael rahul raj rajesh ralph randy ranjit raphael ravi ' +
  'ray raymond reginald rene rené ricardo richard rick ricky robert roberto rodney roger roland ron ' +
  'ronald ross roy russell ryan sam samuel sandeep sanjay santiago scott sean sebastian sebastien ' +
  'sébastien sergio seth shane shawn simon spencer stanley stephane stéphane stephen steve steven ' +
  'stuart sunil sylvain takeshi tariq ted terrence terry theodore thomas tim timothy todd tom tommy ' +
  'tony travis trevor troy tunde tyler vernon victor vijay vincent walter warren wayne wei wesley ' +
  'william willie wyatt xavier youssef yusuf yves zachary ' +
  // Africa
  'abebe abena abeni abiola achieng ade adebayo adama adanna adwoa afia akin akinyi akosua ama amahle ' +
  'amara amani aminata amadou anele awa ayanda ayo ayodele babajide babatunde bongani boubacar bukola ' +
  'chiamaka chidinma chiedza chika chinedu chinwe chioma chukwuemeka damilola ebele ebere efua ekow esi ' +
  'fatou fatuma femi folake funmilayo gugu ibrahima ifeanyi ifeoma ikenna jabari jabulani jelani kagiso ' +
  'kamau karabo katlego khadija khadijah kiprono kipchoge kojo kwabena kwadwo kwaku kwasi lerato ' +
  'lindiwe lwazi makena mamadou mandla moussa mpho mwangi naledi nandi ndidi neema ngozi njeri nkechi ' +
  'nkosana nomsa nomvula nyambura obinna oluwaseun olumide oluwaseyi oumar ousmane otieno palesa ' +
  'refilwe rutendo seydou sibongile simphiwe sipho siyabonga tapiwa tariro tatenda tayo temitope thabo ' +
  'thandeka thandi thandiwe themba tinashe tolu tumelo uche unathi wanjiku wanjiru wambui yaa yaw ' +
  'yetunde zainab zanele zola zodwa selam tesfaye tigist mulugeta hiwot ' +
  // Arabic, Persian, Turkish, Hebrew, Central Asia
  'abbas abdallah abdelkader abdulaziz abdulrahman adel afshin ahlam alaa amal amer amine amjad anas ' +
  'anwar arash arezoo asma asmaa ayman aya aylin ayse ayşe aziz azadeh badr bahar bassam behrouz burak ' +
  'bushra cem cihan dalal dalia dariush daud deniz dina ebru eitan elif emin emine emre eran fadi fadwa ' +
  'farah farhad farid farida faris fariba farouk fatemeh fatma fawzi firas ghassan hadi hadeel hakan ' +
  'hakim halima hamed hamid hanan hani hasan hatice haydar hisham hossein huda hussain hussein ibrahim ' +
  'idris ilan imane inbar iman ismail jamila jawad karima kemal khaled khalid khalil kareem laila laleh ' +
  'latifa leyla lina lior loubna mahdi mahmoud mahsa majid malak malika maha manal mansour marwan marwa ' +
  'mehdi mehmet meir merve mina mohamad mona mordechai moshe mostafa mounir mourad murat mustafa nabil ' +
  'nader nadav naima najwa nasser nasreen navid nawal nazanin nida nima nir nisreen niloufar noor noura ' +
  'noam nour oguz omid omer oren orhan osama osman ozan parisa parvin rachid rami ramin rana rania ' +
  'rashid rasha raya reem reza riyad roya rouba roxana ruqayya saad sabah sahar salah salem salim salma ' +
  'samar sameh sami samira sana sarit selim selin serkan shadi shahid shahzad shira shirin shlomo siham ' +
  'soraya souad suleiman sultana tahir talia taner tal tamar tarek thamer tzipi umar umit usman wael ' +
  'walid wassim yael yahya yair yasmin yasmine yasemin yaron yitzhak yonatan yosef yousef zahra zaid ' +
  'zaynab zeinab zeynep ziad zohar zvi ' +
  // South Asia
  'aarav aarti abhijit abhishek aditi aditya aishwarya ajay ajit akash akhil akshay amitabh amrita ' +
  'amrit anand ananya aniket anirudh anjana anjani ankit ankita ankur anshul anuradha anushka aparna ' +
  'archana arnav arvind asha ashish ashwin avinash ayesha ayush babar balwinder bhavna bhavesh chandra ' +
  'chandrika chetan darshan deepika devika dhruv dilip dinesh divya farhan fahad farooq faiza gagan ' +
  'ganesh gauri gaurav geeta girish gopal govind gurmeet gurmukh gurbachan harish harsh harsha harshad ' +
  'hema hemant himanshu imtiaz indira ishaan ishita jagdish jagjit jasmeet jasmine jatin jayesh jaya ' +
  'jyoti kabir kamal kamala karthik kartik karuna kiran kirti kishore komal krishna krishnan kunal ' +
  'lakshmi lalit lakshman lata madhav madhu madhuri mahesh mahendra mahima manish manisha manju manoj ' +
  'meenakshi meena mehul milind mohan mohit monika mridula mukesh murali nandini narendra naresh naveed ' +
  'naveen navjot navneet neelam neeraj neeta nikhil nilesh nimesh nirmala nisha nitin nitya padma ' +
  'pallavi pankaj paramjit parminder parth parul poonam prabhakar pradeep prakash pranav prasad ' +
  'prashant prateek pratik praveen preeti priyanka puneet purnima rachna radha radhika raghav raghu ' +
  'rahim rajan rajat rajeev rajendra rajeshwari rajiv rajni rakesh ramesh ramya ranjana rashmi ratna ' +
  'rekha reshma rishi ritu rohan rohini rohit roshan ruchi rukmini rupa rupinder sachin sadia sagar ' +
  'sahil saira sajid salman samir sandhya sangeeta sanjana sanjeev santosh sarita satish saurabh savita ' +
  'seema shabana shabnam shalini shankar sharad sharmila shashi shilpa shreya shruti shubham shweta ' +
  'shyam siddharth sita smita sneha sonal sonali sonia srinivas subhash sudha sudhir suhas sujata ' +
  'sukhdeep sukhwinder suman sumit sunaina sundar surendra suresh surinder sushil sushma swapna swati ' +
  'tanvi tanveer tarun tejas uma umesh usha vandana varun vasant venkat venkatesh vidya vikas vikram ' +
  'vinay vineet vinod vipul vishal vivek waqas yash yogesh yousaf zara zeeshan zubair nadeem nasir ' +
  'rizwan samina shazia sanduni dilani nuwan chaminda kasun tharindu ' +
  // East and Southeast Asia
  'aiko akane akihiko akiko akira amihan anh asami ayaka ayako ayumi bayani binh byung chae chanh ' +
  'chihiro chiyo cuong daiki daisuke datu dewi duc eiji emi eun fumiko gita hae haruka haruki haruto ' +
  'hayato hideki hideo hien hieu hikaru hiroko hiroki hiromi hitomi hoang hsin huong hyun ichiro indah ' +
  'isamu jia jiho jin jing jisoo jiwoo joon jun junko kaito kana kaori katsumi kazuki kazuo kazuko ' +
  'keisuke kenta khanh kiko kimiko kiyoshi koji kosuke kumiko kyoko ling linh mai makoto manami mariko ' +
  'masahiro masako masato mayumi megumi mika miki minh minjun misaki mitsuko miyuki momoko naoki naoko ' +
  'nanami natsuki ngoc nguyet nhung nobuko noboru noriko osamu phuong putri quang quoc quynh reiko riko ' +
  'rizal rina ryo ryota ryu sachiko satoshi satsuki seiji setsuko shigeru shinichi shinji shiori shiro ' +
  'shota shun siti sumiko susumu tadashi takahiro takashi takumi taro tatsuya thanh thao thuy tien ' +
  'tomoko tomomi toshiko trang trinh tuan tuyen tuyet umeko wing xiao xin xiaoming xiu yan yasuko yijun ' +
  'ying yoko yong yoon yoshiko yosuke yui yukiko yuko yumi yuna yuto yutaka zhen budi agus bambang eko ' +
  'joko sri wati nur nurul aisyah azlan faizal farhana hafiz haziq izzat syafiq roslan rodel rommel ' +
  'ronaldo jomar maricel marites marivic rowena rosalinda analyn arnel danilo edgardo efren ernesto ' +
  'jhun jovelyn lorna luzviminda melchor nestor reynaldo rogelio romeo teresita wilfredo somchai somsak ' +
  'supaporn siriporn nattapong kanya ' +
  // Spanish and Portuguese
  'adela adriano afonso agustin agustín aitana alba alejandra alfonso alfredo almudena alonso alvaro ' +
  'álvaro amparo anabel andrés andreia angel ángel ángela angeles antonia araceli ariel arturo asuncion ' +
  'azucena bartolome beatriz begoña belen belén benito bernardo berta blanca breno bruna bruno caetano ' +
  'caio camilo carina carlota carmela carolina catalina catarina cayetana cesar césar chema clarissa ' +
  'claudio clemente concepcion concepción conchita cristian cristiano cristobal cristóbal damian damián ' +
  'debora débora delfina diogo dionisio domingo duarte edson elisa eloisa elvira emiliano emilio ' +
  'encarnacion enzo esteban estela estefania estefanía eugenia eugenio eulalia ezequiel fabiana fabio ' +
  'fabiola fabricio facundo federico felipa felipe fermin filipa filipe flavia flavio francisca gael ' +
  'gerardo germán gilberto giovanna gisela gonçalo goncalo gonzalo graciela gregorio guillermo ' +
  'gustavo heitor helder héctor heriberto hernan hernán hilda horacio hortensia humberto ignacio igor ' +
  'ines inés inês inma inmaculada irma isaura isidro ismael itziar ivette jacinta jaime jair javi jesús ' +
  'jimena joana joão joao joaquin joaquín jonatan jordi jorgelina josefa josefina juana juanita julieta ' +
  'julio katia kleber laia laercio larissa leandro leire leonardo leonor leopoldo letícia lidia ligia ' +
  'lourdes luciana luciano lucía ludmila luisa luiz lupita macarena magdalena maite manolo manoel ' +
  'manuela marcela marcelo margarita margarida mariana mariano maribel maricarmen marina marta martina ' +
  'martín mateus matias matías maura mauricio mauro mayra mercedes micaela miguelina milagros milton ' +
  'mireia mirta moises moisés montse montserrat murilo nayara nelida nélida nelson nerea néstor neus ' +
  'nico nicanor nieves nilda noelia norberto nuno nuria núria octavio ofelia olga oriol orlando osvaldo ' +
  'otavio pablo paco paloma paola patricio paulina paulo pepe pilar pinar piedad quim rafaela raimundo ' +
  'ramiro ramon ramón raquel raul raúl rebeca renata renato rocio rocío rodolfo rodrigo rogerio rogério ' +
  'rolando romina roque rosana rosangela rosaura ruben rubén rui salome salomé salvador sancho sandro ' +
  'saul saúl silvia silvina silvio simão sofía soledad susana tadeu tania telma teodoro tereza thiago ' +
  'tiago tomas tomás trinidad ulises valentin valentín valeria vania vasco verónica vicente víctor ' +
  'vinicius virgilio vitor vítor viviana wagner walmir wellington xavi yadira yago yolanda zulma ' +
  // French
  'adele adèle agathe agnès alain albane alexandre alix aline aliénor alphonse amandine ambroise amelie ' +
  'amélie anaïs anais andrée angele angèle anouk antoine apolline ariane armand armelle arnaud aude ' +
  'aurelie aurélie aurélien aurelien axel axelle baptiste bastien benedicte bénédicte benoite berenice ' +
  'bérénice bertrand blandine brigitte capucine cedric cédric celestine christelle christiane ' +
  'christophe clemence clémence clement clément clementine clémentine clotilde colette coralie corinne ' +
  'cyril cyrille daniele danièle delphine didier dominique dorothée eleonore éléonore elise élise ' +
  'élodie elodie éloïse emeline emilie émilie émile emile emmanuelle éric estelle etienne étienne ' +
  'eugénie eve ève fabien fabienne fabrice fanny felicite félix florent florian françoise francoise ' +
  'frederic frédéric frédérique frederique gaelle gaëlle gaetan gaëtan gaspard gaston geoffroy gerard ' +
  'gérard germain germaine ghislain ghislaine gilles gisèle gregoire grégoire guilhem gustave gwenaelle ' +
  'helene hélène henri henriette hervé herve honoré hortense hubert huguette isabeau jacques jean jean- ' +
  'pierre jeannine jeannot jérôme jerémie jérémie jeremie jocelyne joëlle joelle joël jonas joséphine ' +
  'jules juliane karine laetitia laëtitia laure laurence laurent léa lea léon leonie léonie liliane ' +
  'lionel loic loïc louane lucette lucie lucien lucienne ludovic lydie mael maël maelle maëlle magali ' +
  'marc-andré margaux margot marguerite marianne marielle marius marthe martine mathilde maud mélanie ' +
  'mélissa mireille morgane muriel myriam nadege nadège nadine ninon noë noemie noémie océane odette ' +
  'odile olivier ophelie ophélie pascal pascale patrice paulette perrine philippine pierrette quentin ' +
  'raoul raymonde regine régine régis regis remi rémi rémy remy renaud rodolphe rodrigue romain romane ' +
  'rose-marie roseline sabine sandrine sebastienne severine séverine solange solène solene soline ' +
  'steeve stéphanie sylvette sylviane tanguy tatiana thaïs théo theo thérèse therese thibault thibaut ' +
  'thierry timothée timothee tristan ugo valentine valérie veronique véronique victoire viviane yann ' +
  'yannick yohan yolande yvan yvette yvon zélie ' +
  // German, Dutch, Nordic
  'achim adelheid agneta aksel albrecht alf alfons alois anders andreas angelika anja anke anna-lena ' +
  'annegret anneke anneliese annika ansgar antje anton arend arjen arne arno arvid åsa asbjørn asger ' +
  'aslaug astrid barbro bart beate bengt benedikt bernd bernhard berit bettina birger birgit birgitta ' +
  'birgitte birte bjarne bjorn björn bjørn bo bodil börje bram brigitta britta britt burkhard camilla ' +
  'carsten casper caspar christa christel christer christiaan christian christof christoph claas claus ' +
  'clemens coen cornelia cornelis dagfinn dagmar daan detlef diederik dieter dietmar dietrich dirk ' +
  'doortje dorit dorte dorthe eberhard ebba eckhard egil egon eirik elfriede elin elke ellinor elna ' +
  'elsbeth emil enno erling erna ernst erwin eskil esben ewald fabian felicitas femke ferdinand fleur ' +
  'floris folke franz franziska fredrik frauke freya frida friederike friedhelm friedrich frieda frits ' +
  'fritz gabriele gabi geert geertje geir gerd gerda gerhard gerrit gert gertrud gijs gitte göran goran ' +
  'gottfried greet greta gudrun guido gunnar gunilla gunter günter günther gunther gustaf gustav guus ' +
  'haakon håkan hakon hampus hanne hannelore hannes hans hans-peter harald hartmut hauke hedda hedwig ' +
  'heiko heike heiner heinrich heinz helga helge hella helle helmut hendrik hendrika henk henning ' +
  'henrik herman hermann hilde hildegard hinrich holger horst ilka ilona ilse imke inga ingeborg inge ' +
  'inger ingmar ingrid ingvild inka irmgard isolde iris jaap jakob jan janine janna jannik janneke ' +
  'jannie jari jelle jens jeroen jesper jette joachim jobst jochen joep johan johann johanna johannes ' +
  'joost jörg jorg jorgen jørgen jörn joris jost jürgen jurgen jurriaan jutta kaare kai kaj karel karin ' +
  'karl-heinz karlheinz karsten kasper katarina katarzyna katharina kathrin katja katrien katrin kees ' +
  'kerstin kirsten kjell kjersti klaas klaus knud knut konrad koen konstantin kristian kristoffer kurt ' +
  'lars lasse laurens leif lene lennart leopold liesbeth lieke lieselotte linnea lisbeth liselotte liv ' +
  'lothar lotte lotta lovisa ludger ludwig luise lukas lutz maarten maartje mads magda magnus maike ' +
  'maja malin malte manfred mareike maren margarethe margareta margit margriet margrit marieke marijke ' +
  'marika mariska marit marita marja marjan marlies marlis marten mårten martijn mathias mathilda ' +
  'matilda mats matthias matthijs mechthild meike merete merel mette michaela michiel mieke mikael ' +
  'mikkel mirjam moritz morten nele nadja nanna nicolai niels nienke niklas nils norbert olaf olav ole ' +
  'olof oskar oswald otto ove pål pär pelle petra petter pia piet pieter ragnar ragnhild rainer ralf ' +
  'rasmus rebecka reiner reinhard reinhold renate rieke rik rikke roald roel rolf ronja rosemarie ' +
  'rosmarie rudi rüdiger rudolf rune runar ruud sander sanne saskia sascha siegfried sieglinde sigmund ' +
  'sigrid sigurd silke siri siv sjoerd sofie solveig sonja sönke sören søren soren stefan stefanie ' +
  'steffen sten stien stig stijn sven svend svenja sverre swantje sybille tabea tanja teun theodor ' +
  'theresia thijs thilo thorsten thorben tilman timo tobias tor torben tord tore torsten torbjörn ' +
  'torbjørn tove trine truus tuva udo ulf uli ulla ulrich ulrike urs ursula ute uwe vegard veit vibeke ' +
  'vidar vigdis viktor viktoria volker waldemar walburga wenche werner wessel wiebke wilhelm wilhelmina ' +
  'willem wim winfried wolfgang wouter xander yara yngve ' +
  // Finnish, Baltic, Greek, Italian
  'aino aleksi anneli antti arto eero eeva eija eila esa hannu heikki heli hilkka ilkka ilmari irja ' +
  'jaakko jaana janne jarkko jarmo jorma jouni juha juhani jukka jussi kaija kaisa kalevi kimmo kirsi ' +
  'lauri leena maija marjatta marko markku matti merja mikko minna olli osmo outi paavo päivi pasi ' +
  'pekka pentti petri pirjo pirkko raija raimo reijo riikka riitta risto ritva saara sanna sari satu ' +
  'seppo sirpa sinikka taina tapio tarja teemu terhi tero tiina toivo toni tuija tuomas tuula urho ' +
  'veikko vesa ville agnese aija aivars andris anete arturs dace dainis edgars gunta guntis ieva ilze ' +
  'inese janis jānis juris kaspars laima liga līga maris māris martins mārtiņš raimonds sandris uldis ' +
  'valdis zane algirdas audrius birute darius egle giedre gintaras jurate kestutis linas mantas ' +
  'rimantas saulius vytautas kristjan margus tiit toomas urmas achilleas alexandros anastasios angeliki ' +
  'apostolos aristotelis athanasios chara christos chrysa dimitra dimitri dimitris dimitrios efthymia ' +
  'eirini eleftheria eleftherios eleni evangelia evangelos evi fotini fotis georgios giannis giorgos ' +
  'ioanna ioannis irini kalliope katerina kostas konstantina konstantinos kyriaki kyriakos lefteris ' +
  'leonidas makis manolis michalis nektaria nikolaos nikoletta nikos panagiota panagiotis pantelis ' +
  'paraskevi petros sofoklis sokratis sotiris spiros spyros stamatis stavros stelios takis thanasis ' +
  'theodora theodoros vangelis vasiliki vasilis vassilis xenia yannis yiannis yorgos alessandra ' +
  'alessandro alessia alessio aldo ambra amedeo annalisa annamaria antonella antonino armando benedetta ' +
  'biagio brunella carlotta carlo carmelo carmine caterina cesare chiara cinzia ciro concetta corrado ' +
  'cosimo costanza dario davide diletta domenica domenico donatella donatello donato edoardo eleonora ' +
  'elisabetta emanuela emanuele enrico enza ermanno ettore fabrizio federica ferruccio filippo filomena ' +
  'fiorella francesca francesco franca franco fulvio gaetano genaro gennaro ginevra giacomo giada ' +
  'gianfranco gianluca gianluigi gianmarco gianna gianni gianpaolo gino gioia giorgia giorgio giovanni ' +
  'giulia giuliana giuliano giulio giuseppe giuseppina graziella graziano guglielmo ignazio ilaria ' +
  'immacolata ivana jacopo lavinia letizia lia liliana lino livia livio lorella lorenza lorenzo ' +
  'loredana luca lucio lucrezia ludovica luigi luigia maddalena manlio marcella marcello margherita ' +
  'mariagrazia marilena mariella marisa massimiliano massimo matilde matteo mattia maurizio michela ' +
  'michele mirella mirko nicola nicoletta nicolò nunzia nunzio oreste ornella orazio paolo pasquale ' +
  'patrizia piera pierluigi piero pietro raffaela raffaele raffaella renzo riccardo rinaldo rocco ' +
  'romano rosalba rosanna rosaria ruggero sabatino salvatore samuele santino saverio serena settimio ' +
  'silvana silvano simona simonetta stefania stefano tiziana tiziano tommaso ubaldo umberto valerio ' +
  'vincenza vincenzo vito vittoria vittorio ' +
  // Slavic, Balkan, Romanian, Hungarian, Caucasus
  'adrienn ákos alajos albena aleksandar aleksander aleksandr aleksandra aleksei alexandru alexei ' +
  'alexey alojz anastasija anastasiya anatoly anca andreea andrei andrej andrey andrii andrzej andriy ' +
  'aneta ante antonín arkady artem artur atanas attila bálint balazs balázs barbora bartosz beata béla ' +
  'bernadeta blagoj bogdan bohdan bojan boris borislav bozena bożena branislav branka branko bronislaw ' +
  'catalin cătălin cezary corina cosmin costin czeslaw czesław dagmara damir damyan daniil danijela ' +
  'danuta darina dariusz darko davit denis denisa desislava dejan dimitar dmitri dmitriy dmitro dmitry ' +
  'dmytro dorin dorota doina dragan dragana dragos dragoș drago dumitru edita edyta ekaterina ela ' +
  'elzbieta elżbieta erzsébet eszter ewa ferenc filip florin franciszek františek gábor gabor galina ' +
  'genadiy georgi gheorghe giorgi gordana grigory grzegorz györgy halina halyna henryk hristo hryhoriy ' +
  'ihor ildikó ileana ilie ilia iliana ilija ilya imre inna ioana ioan ion ionel ionut ionuț irena ' +
  'irina istván istvan iva ivanka ivaylo ivo iwona izabela jacek jadwiga jakub jana janusz jarmila ' +
  'jaroslav jaroslaw jarosław jelena jerzy jindrich jiri jiří jolanta josef josip jozef józef jozsef ' +
  'józsef juraj justyna kamil kamila karolina karol kasia katalin kateryna kateřina katya kazimierz ' +
  'kinga kira kirill klara klára krisztina krystyna krzysztof ksenia laszlo lászló larisa larysa ' +
  'laurentiu lech leonid lenka leszek levan libor lidiya liliya ljiljana ljubica lubomir lucian lucyna ' +
  'luka lukasz łukasz lyubov lyudmila maciej madalina mădălina maksim maksym malgorzata małgorzata ' +
  'marcin marek marian marija mariya mariusz markéta martyna maryana mateusz matej matyas mátyás ' +
  'mihaela mihai mihail mikhail mikolaj mikołaj milan milena milica milos miloš milorad mira mirela ' +
  'mirjana miroslav miroslava miroslaw mirosław mladen mykhailo mykola nadezhda nana nataliya nataliia ' +
  'natalya natasa nataša nemanja nenad nicoleta nikita nikola nikolai nikolay nino nikoloz oana ' +
  'octavian oksana olena oleg oleh oleksandr oleksii olha ondrej ondřej ovidiu patrik patrycja pavel ' +
  'pavla pavlo pawel paweł petar petr petro piotr plamen predrag przemyslaw przemysław radek radka ' +
  'radmila radoslav radosław radu rafal rafał raluca razvan răzvan roksana roman romana rostislav ' +
  'rusudan ruslan rustam ryszard sanja sandor sándor serghei sergei sergey sergii serhii serhiy silviu ' +
  'sinisa slavica slavko slawomir sławomir slobodan snezana snežana sorin stanislav stanislaw stanisław ' +
  'stanko stela stepan svetlana svitlana sylwia szilvia szymon tadeusz tamas tamás taras tatjana ' +
  'tatyana tetiana tibor tihomir timea todor tomáš tomasz tomislav tudor urszula václav vaclav vadim ' +
  'valentyn valeriu valeriy valeri vaneska vanja vasil vasile vasilica vasily vasyl veronika vesna ' +
  'viera viktoriia viktoriya viorel viorica violeta vit vitali vitaliy vitaly vlad vladimir vladislav ' +
  'vladyslav volodymyr vojtech vojtěch vyacheslav wieslaw wiesław wiktor wiktoria witold wladyslaw ' +
  'władysław wojciech yana yaroslav yaroslava yaryna yegor yelena yevgeny yevhen yulia yuliia yuliya ' +
  'yuri yuriy yurii zbigniew zdenek zdeněk zdenka zeljko željko zlata zofia zoltan zoltán zoran zsofia ' +
  'zsófia zsolt zsuzsanna zurab zuzana aram armen artak ashot gagik gevorg hayk hovhannes lusine narek ' +
  'naira nune tigran vahe vardan aigerim aliya aizhan alisher bakhyt bekzat daniyar dilnoza dinara ' +
  'gulnara marat nurlan temirlan timur zhanna ' +
  // Ireland, Wales, Scotland, UK, Australia, New Zealand, Pacific, Caribbean, more of North America
  'ailsa aine áine aislinn aisling alasdair alastair alistair aled angharad angus anwen aoife aoibheann ' +
  'archie arwen bethan blodwen bronagh bronwen bronwyn bryn caitriona caoimhe cadhla callum calum ' +
  'cameron carys catrin catriona cerys ceri ciara cian cillian ciaran ciarán cliona clodagh colm conor ' +
  'cormac daithi dai dafydd daragh darragh declan deirdre delyth dermot diarmuid donal donncha donnacha ' +
  'dougal duncan dylis eabha éabha eamon éamon eamonn éamonn eilidh eimear elspeth emlyn emrys emyr ' +
  'eoghan eoin ewan euan ffion fergal fergus finbar fintan finn finlay fionn fionnuala fiadh fraser ' +
  'gavan geraint gethin glenys gráinne grainne gruffydd gwenllian gwyn gwyneth hamish heulwen hywel ' +
  'iain ieuan ifan imogen iona islay isla ishbel iwan jago keeley kenna kerry kieran kieron kirsty ' +
  'kirstie lachlan leighton llinos lorcan lowri mairead máiréad mairi maeve máire mhairi malachy maebh ' +
  'moira morag morwenna muireann murdo myfanwy neasa nerys niall niamh nia nollaig oisin oisín olwen ' +
  'oonagh orla órla orlagh owain padraig pádraig padraic pádraic peadar phoebe poppy rhiannon rhian ' +
  'rhodri rhona rhys roisin róisín ronan rónán rory ruairi ruairí saoirse seamus séamus sinead sinéad ' +
  'siobhan siobhán sian siân sioned sorcha struan tadhg tomos tegan una úna wyn alfie allegra amari ' +
  'aubrey ayla barnaby beatrix bertha bertie bethanie blair blythe brantley braxton brayden breanna ' +
  'brenna briana brielle bridgette brittney brodie bronson brynn cade caden callie candice carissa ' +
  'carlene casandra cassidy cassie cathleen celia charisse charmaine cherie christi christie christal ' +
  'clarice clark claudette clint clive coby colby cole colton cooper corey cornelius cory cristal cyrus ' +
  'daisy dakota damien damon dane danica dante daria darnell darrell daryl daryn dashawn davina davis ' +
  'dawson deandre deangelo deidre delaney delbert delilah delores demetrius denny derrick deshawn ' +
  'destiny devin devon devonte dexter dianna dion dominick donnell donovan dora doreen dorian dorothea ' +
  'dre drew dwight earline earnest ebony edna edmund edwina effie elaina elias elisabeth elisha elliot ' +
  'elmer elsie elton elvin elvis emmett emery erick ernest ernestine esmeralda esmé ester ethel etta ' +
  'eunice evangeline everett ezra faye felicity fern flora forrest franklyn freddie freida gabriella ' +
  'garrett gemma georgina gertrude gideon gilda gillian ginger glenda glenna goldie gracie gretchen ' +
  'griffin gus gwendolyn hank hannibal harley harriet harriett hattie hazel heath henrietta hester ' +
  'hiram holden homer horace howie ignatius ike imani imelda ina inez ira irvin irving isaiah isabela ' +
  'isaias isiah ivy izabella jackie jacklyn jaden jaheim jaida jalen jamar jamel jameson janelle ' +
  'janette jarrod jarvis jasmin jasper javon jayden jayla jaylen jaylene jayne jeanie jeannie jeannette ' +
  'jedediah jeffery jenelle jenifer jeremiah jermaine jerrod jerald jess jessa jessie jessika joanie ' +
  'jodi jodie jody joey johnathan johnathon johnnie jolene joni jordana jordyn josephina josiah josie ' +
  'jovan judd jude judi julianna julianne julius juliet justine kaden kaitlin kaleb kali kameron kara ' +
  'karla karson kasey kassandra kathi kathie kathryne katy kaya kaylee kaylin keanu keegan keisha ' +
  'kellan kelley kelli kellie kelvin kendall kendrick kennedy keri kerri keshia kevon kiana kiara ' +
  'kiersten kimberley kip kirby kirk kobe kori kourtney kris krista kristi kristie kristine kristy ' +
  'krysta kurtis kylee lacey lamar lamont lana landon lara lashonda latasha latisha latonya latoya ' +
  'laurel lavonne lawanda leann leanne leanna leeann leland lela lenora leona leonora lesley lester ' +
  'levi lila lilian lilly lily linus liza lizzie lola lonnie lora loren lorelei lorena lori lottie ' +
  'louie louisa lucinda lucius luella lula luther lyla lyle lynda lynette lynne mabel mable maddie ' +
  'maddison mae malachi malia malik mallory marcie marcy margery margie mariam marilynn maritza markus ' +
  'marla marley marlon marquis marsha marshall marty marva matt mattie maude maxine mckenna mckenzie ' +
  'melba melinda melody merle mervin micah micheal mickey millicent millie milo mindy minerva minnie ' +
  'mitch moe mollie montana morris moses myles myra myrna myrtle nanette nannette nate nell nellie ' +
  'nettie neva neville nickolas nigel nikki noel noelle noemi nola nolan noreen octavia odell odessa ' +
  'ollie ophelia oprah ora orville otis ottilie pam pansy parker patsy patti patty pearlie penny percy ' +
  'perry pete petunia phil polly porter presley preston prudence quincy quinn quinton rachael rachelle ' +
  'rae raelynn raheem ramona randal randall randolph rashad raven raymundo reagan reanna reba reese ' +
  'reggie regan reid rex reynolds rhea rhett richie rob robbie robyn rocky roderick ronda ronnie ' +
  'roosevelt rosalyn rosalind rosanne roscoe roselyn rosetta rosie roslyn rowan roxie rubin rudolph ' +
  'rudy rufus rupert russ rusty ruthie ryder rylee sally sammy sandi sandy santos sasha scarlett ' +
  'scottie selena selina selma shana shania shanice shanna shanon shaniqua shari sharlene sharonda ' +
  'shaun shauna shawna sheena shelia shelly sheldon sheree sheri sherri sherrie sherman sheryl shirlene ' +
  'shonda silas simeon sidney skye skylar solomon sondra sonny sonya stan stevie stewart sue susanna ' +
  'susannah susie suzette sybil sylvester tabatha tabitha tamera tameka tamika tanisha tasha tatum ' +
  'teddy terence teri terrance terrell terri terrie tess tessa thad thaddeus thelma theron tia tiana ' +
  'timmy tisha toby tommie tonya tori tracey traci tracie trent trenton trey tricia trina trisha ' +
  'tristen trudy tucker twila ty tyrell tyrone tyson ulysses valarie vaughn velma verna vickie vicky ' +
  'vilma vince violet virgil vivienne wade walker wallace wally waylon webster wendell wendi wilbert ' +
  'wilbur wilda wiley wilfred willa willard willis wilma winifred winnie winston woodrow zachariah zack ' +
  'zelda zion aroha anahera hemi hoani kahu kiri mere ngaio nikau rangi tama tane wiremu moana kalani ' +
  'keoni leilani kealoha makoa nalani momi sione semisi mele losa tavita lagi ioane manu sefa ' +
  // More names from around the world (0.5.0)
  'bence máté levente dominik marcell milán zalán lilla hanna léna réka dóra nóra emese enikő boglárka ' +
  'bríd brid blessing oluwakemi oluwatobi oluwadamilola adaeze adaobi chukwudi nnamdi obiageli zikora ' +
  'tunji segun kehinde taiwo bisi titilayo kwesi akua maame wairimu mumbi kariuki mwende kiptoo cheptoo ' +
  'atieno zuri nomfundo nokuthula lungile bonginkosi tshepo kgosi tebogo xolani ayodeji olamide zubaida ' +
  'halimatou aïcha aicha xiomara yamileth itzel citlali nayeli yesica yessica brayan yuliana anahí ' +
  'anahi marisela griselda leandra jacinto edilson jefferson everton luana thais raissa tainá cauã ' +
  'joaquina sanvi vihaan reyansh advait anaya navya inaya zoya mahnoor hira shoaib farzana nusrat ' +
  'tahmina rafiq shahin kamrul sumaiya tasnim rukhsana saima sidra hammad junaid daniyal zain zainul ' +
  'kavita kavitha lavanya swetha revathi murugan selvam senthil anjum gulshan harbhajan jaspal ' +
  'kulwinder rajinder baljit navdeep thị hồng vân hye-jin ji-woo min-jun seo-yeon xiaoyu zihan yuxuan ' +
  'jiahui meiling weiming junhao xinyi yifan haoran zhiwei jianguo guoqiang xiuying mingyu jihoon ' +
  'minseo soojin eunji hyunwoo sunghoon taeyang hinata souta sota kaede ayane chinatsu natsumi tsubasa ' +
  'hayate nyein aung thiri sokha dara bopha sreymom noy somphone kinsley paisley everly nevaeh jaxon ' +
  'jaxson grayson greyson jace ryker easton sawyer brody brynlee kaylani zayden aiden caiden ezekiel ' +
  'gunner maverick palmer sloane teagan maddox kingston oluf ragna ingunn halvard sverri birna sigríður ' +
  'guðrún jón ólafur björk eydís tuulikki veera iida oona eetu ossi kadri liis triin mihkel siiri zita ' +
  'milda ugnė danutė levon astghik sevak tamta ketevan lasha irakli vakhtang nodar mzia rovshan elchin ' +
  'aysel nigar gulnaz feruza shahnoza aziza jasur otabek ainur nursultan zarina mirwais zalmai farzad ' +
  'farshid mahnaz golnaz payam pouya siavash kaveh nasrin mahin simin parviz bijan shahram zohreh ' +
  'soheila behnaz layal rima samia souhail nizar wissam ghada hala lamia joumana maysa nagham rawan ' +
  'tala yazan zeina laith qais mutaz ibtisam wafa wafaa hind asil ' +
  // Names used for anyone
  'alex casey dana jordan kelly kim leslie morgan pat riley robin taylor'
).split(/\s+/));

// Common surnames. Ones that are also everyday words (Baker, Hill, Young) are left out.
window.ROSE_SURNAMES = new Set((
  // Added in 0.6.0, from many countries
  'castellan pritchard haugen myklebust feldman wimmer hofstätter hofstatter ceban lupu mureșan ' +
  'muresan quispe pemberton hanley kemble ashcombe harrow whitman oyelaran nyström nystrom ' +
  'østergaard ostergaard haugland virtanen korhonen nieminen mäkinen makinen laine heikkinen ' +
  'pedersen nilsen kristiansen berntsen halvorsen iversen karlsson nilsson pettersson sandberg ' +
  'bergström bergstrom krajewski kaminski kamiński lewandowski zielinski zieliński szymański ' +
  'szymanski woźniak wozniak dąbrowski dabrowski kozłowski kozlowski jankowski mazur krawczyk ' +
  'piotrowski grabowski nowakowski pawłowski pawlowski zawadzka krajewska wisniewska wisniewski ' +
  'svoboda novotný novotny dvořák dvorak černý procházka prochazka kučera kucera veselý horák horak ' +
  'němec nemec ionescu radu dumitru stan stoica gheorghe matei ciobanu rusu dimitrov dimitrova ' +
  'georgiev georgieva todorov todorova nikolov nikolova papadakis nikolaidis pappas kaya çelik ' +
  'celik şahin sahin yıldız yildiz öztürk ozturk aydın aydin ozdemir doğan dogan kılıç kilic aslan ' +
  'çetin cetin koç okoro eze obi nwosu achebe balogun ogunleye afolabi olawale abiodun agyeman ' +
  'sesay koroma conteh bangura mwangi njoroge kariuki otieno ochieng odhiambo wanjala oduya ' +
  'ssekandi nakato mugisha museveni tesfaye bekele girma alemu dlamini khumalo mokoena mthembu ' +
  'sithole pillay govender moodley botha coetzee merwe pretorius swanepoel deshpande iyengar naidu ' +
  'chowdhury mukherjee chatterjee ghosh rawat negi bisht rathore chauhan dhillon grewal bajwa ' +
  'benali hamidouche belkacem bouzid mansoori harbi qahtani ghamdi otaibi zahrani shammari dosari ' +
  'mutairi hashimi haddad mansour warsame bélanger belanger simard caron beaulieu cloutier dubé ' +
  'dube lacombe verdier delacroix treviño trevino villarreal cisneros cordero escobedo quintanilla ' +
  'zavala barragán barragan paredes antunes moura vasconcelos nogueira cavalcanti queiroz ferrante ' +
  'bertoni lombardi galli fontana barbieri inoue kimura hayashi mori pruszynski bunting fairley ' +
  'hallam lawson kettering maddox renshaw thackeray wainwright braithwaite ramsbottom entwistle ' +
  'ormerod postlethwaite cholmondeley featherstone hargreave hargreaves dunleavy fitzpatrick ' +
  'o\'hagan o\'reilly o\'connor o\'sullivan mcdermott mcgrath mckenzie mclaughlin sutherland drummond ' +
  'farquhar ' +
  'abbott abdi abdullahi abrams acosta adams adebayo adeyemi agarwal aguilar aguirre ahmadi akhtar ' +
  'alexander allen alvarado alvarez andersen anderson anderssen andersson andrews appiah arslan asante ' +
  'atkinson avila ayala bailey baldwin banerjee barnes barrera barrett becker beltran beltrán benkirane ' +
  'bennett bergeron bergman bergqvist bernier bertrand bhatt bhattacharya bianchi blanchard boateng ' +
  'bouchard boucher bradley brandt brathwaite brennan brooks brown browne brunner bryant burgess burke ' +
  'byrne cabrera calderon calderón caldwell campbell campos cardenas cardoso carlson carlsson carpenter ' +
  'carr carroll caruso carvalho castellanos castillo castro chan chandler chang chaudhary chaudhry ' +
  'chavez chen cheng cheung chin cho chopra choudhury chow christensen chu chávez clarke cohen coleman ' +
  'collins colombo connolly contreras cortez cox crawford cunningham cárdenas da-silva dahl davidson ' +
  'davies davis delgado demir desai deshmukh diallo diaz diop doherty dominguez domínguez dosanjh doyle ' +
  'dubois duffy dumont duncan dunn duong dupont dupuis duran durán díaz edwards eriksen eriksson ' +
  'escobar espinosa espinoza esposito estrada evans farrell fernandes fernandez fernández ferrara ' +
  'ferrari ferreira ferrer figueroa fischer fitzgerald flanagan fleming fletcher flores fontaine ' +
  'fontenot forbes fortin foster fournier fraser friedman fuentes gagne gagnon gagné gallagher gallo ' +
  'gandhi garcia garcía garza gauthier gelashvili gibbs gibson gill girard goldberg goldstein gomes ' +
  'gomez gonzales gonzalez gonzález gonçalves goyal graham greco greenberg greenwell griffiths guerra ' +
  'guerrero gupta gustafsson gutierrez gutiérrez guzman guzmán gómez haas hagen haidari hamilton hansen ' +
  'hansson haq harris hashemi hassani hernandez hernández herrera hidalgo higgins hoang hoffman ' +
  'hoffmann holmes hosseini howe huang hughes hussaini huynh ibarra iglesias islam ivanov ivanova iyer ' +
  'jacobs jacobsen jansen janssen jensen jha jimenez jiménez johansen johansson johnson johnston jones ' +
  'joshi jovanovic juarez juárez kahn kamara kapadia kapoor kaur keller kelly kennedy khalil khan ' +
  'khanna khoury klein kobayashi kovac kovacs kovač kovács kowalczyk kowalski krause krishnamurthy ' +
  'kruger krüger kulkarni kumar kumari kuznetsov lachance lambert lapointe larsen larsson lavoie ' +
  'leblanc leclerc lefebvre lehmann lemieux leone leroux levesque levy liang lim lin lindberg lindgren ' +
  'lindholm lindqvist lopes lopez lozano lu lund luong ly lévesque lópez macdonald mackay maclean ' +
  'macleod maldonado malhotra mancini marchand marchetti marino markovic marquez martinelli martinez ' +
  'martins martínez matsumoto mbeki mboya mcallister mccarthy mccoy mcdonald mcgregor mckay mckenna ' +
  'mclean mcleod mehra mehrotra mehta mejia mejía melnyk mendes mendez mendoza menon mensah meyer ' +
  'mishra mizrahi mohammadi molina montoya morales moreau moreira moreno moretti morin morrison muller ' +
  'munoz murphy murray muñoz márquez méndez müller naidoo nair nakamura nakashima natarajan navarro ' +
  'ncube ndlovu nel neumann newman ng ngo nguyen nguyễn nielsen nielson nkosi novak novák nowak nunes ' +
  'nunez nyambura núñez obrien ochoa oconnor odonnell ogawa okafor okeke okonkwo okoye olsen olson ' +
  'olsson oneill onyango orozco ortega ortiz osei otero ouellet owusu pacheco padilla papadopoulos ' +
  'paquette parekh parikh patel pathak patil patterson pearson pelletier pena pereira perera perez ' +
  'petersen peterson petersson petrenko petrov petrova peña pham phan phillips pillai pinto poirier ' +
  'ponce popa popescu popov popova prajapati prasad pérez quintero rahman ramirez ramos ramírez rangel ' +
  'rao rasmussen reddy reid reilly reyes reynolds ribeiro richards richardson richter rinaldi rios ' +
  'ritchie rivas rivera robertson robinson robles rocha rodrigues rodriguez rodríguez rojas romano ' +
  'romero rosales rosenberg rossi rousseau rubio ruiz russo ríos saha saito salazar salinas samuels ' +
  'sanchez sanders sandhu sandoval santana santoro sasaki sato sauer savard schmid schmidt schmitt ' +
  'schneider scholz schroeder schröder schultz schulz schwartz schwarz sepulveda sepúlveda serrano shah ' +
  'shaikh shapiro sharma shen shevchenko shimizu sidhu silva simmons simpson singh sinha smirnov smith ' +
  'soares solheim solis solís sorensen sosa soto sousa souza srinivasan stein stephens stevens ' +
  'stevenson stewart suarez subramanian sullivan suzuki suárez svensson szabo szabó sánchez sørensen ' +
  'tajima takahashi tan tanaka tang tavares teixeira tembo thapa thibault thompson thomson torres toth ' +
  'tran tremblay trivedi truong trần tsai turner tóth ueda ulrich valdez valencia vance vandenberg ' +
  'vargas vasquez vazquez vega velasquez velásquez venter verma villanueva vogel vu vásquez vázquez ' +
  'wagner walsh wang wanjiku watanabe watson watts weber weiss whitaker whitfield williams williamson ' +
  'wilson winkler wiśniewska wiśniewski wojcik wolff wong wu wójcik xu yadav yamada yamaguchi yamamoto ' +
  'yang yilmaz yoshida yu yılmaz zamora zapata zhang zhao zheng zhou zhu ziegler zimmerman zimmermann ' +
  'zulu álvarez özdemir'
).split(/\s+/));

// First names that are also a place, a brand, a thing or an AI (Austin, Florence, Mercedes, Claude).
// On their own they are only asked about after words such as "my sister" or "my name is".
window.ROSE_NOT_ALONE = new Set((
  'blessing hind dara tala kingston palmer maverick jefferson wilson everton myra zain adele alba alexa alma amal amber amen amparo andes angel angeles angola april aria arizona art asa ' +
  'asia august aurora austin ava axel ayo bay belen berlin bill blair blanca blue bo bob brandy brave ' +
  'brook brooklyn bud buddy can cara carmel carmen carson carter cash cedar cem chad chai chance ' +
  'charity charlotte chelsea china chip christian clark claude clay cleveland cliff clinton cody colt ' +
  'cooper coral courtney crystal cyrus daisy dakota dale dallas dame dante dawn dean deep delta denver ' +
  'derby destiny devon dewey diamond diego dina dirk dolly dolores don duke earl ebony eden elf elsa ' +
  'emerald emin eve faith fern flora florence florida francisco frank gala gemini gene genesis georgia ' +
  'ginger gita glen gloria glory gold grace graham grant griffin guy halifax harley harmony harper ' +
  'harvard heath heather holly homer honey hope hudson hunter iman imani india indiana ira israel ' +
  'jackson jaguar jan jasmine java jaya jenga jersey jesus jet jewel johnnie jordan journey joy juba ' +
  'judas judge june junior juniper jupiter justice kai kari karma kelvin kennedy kent kenya kerry king ' +
  'kobe lake lance lane laurel leica levi lima lincoln line london louis lourdes luna mac macy madison ' +
  'mae maestro mai major mali malta mama manu mario mark marshall martin max may mccoy melody memphis ' +
  'mercado mercedes mercury mercy merry micro mika milan miles milton ming mini minnie miranda miro ' +
  'mobile monet montana morgan moro nana nelson neo nick nike nil noble noel nova oakley odessa olive ' +
  'ollie orlando otis paddy paige papa paris parker pat pearl pepper percy perry peso phoenix pilar ' +
  'pilot piper polly poppy porsche porter precious prince princess python quincy ram rami ramona rand ' +
  'randy raven ray reed reese regina reid rex rich ricky rio rob robin rocky rod roger roman romeo ' +
  'rosario rose rosetta rowan royal ruby rusty saba sable sage salem sally santiago santos saturn ' +
  'savannah scottie shelby shelly sienna sierra siri skip sky skye skylar sol solomon sonic sonny star ' +
  'sterling stone storm sue summer sunny sydney tate taylor teddy temple tesla tiffany tiger tobacco ' +
  'toni trinidad trinity troy tucker tulsa turkey tyson valencia valentine van victor victoria vienna ' +
  'viola violet virginia vivid wade walker wan ward warren wayne webster wellington wiley will willow ' +
  'winston woody york zion'
).split(/\s+/));

// Everyday words that are never a name by themselves here.
window.ROSE_COMMON_WORDS = new Set((
  'anywhere elsewhere somewhere nowhere everywhere tab install installed files privacy products landing guard tutorial guide guides valued hiring service services resident committee a about above absolute abstract accept access account accounting across act action activity actual ' +
  'actually add address addressed admin advice affordable after afternoon again against age agency ' +
  'agenda agent ago agree agreed agreement ahead aim air all allergic allow almost alone along already ' +
  'also always am amazing amount an analysis and angry announcement annoyed annual another answer ' +
  'anxious any anyone anything anyway apartment app apparently apply appointment appreciate approach ' +
  'approved april are area around arrive art article as ask asking assigned assignment assistant assume ' +
  'at attached attend attention attorney august autumn available average away awesome awful baby back ' +
  'background bad bank based basic basically be beautiful because become bed been before began begin ' +
  'behind being believe below benefit best better between big bill birthday bit black bless blessings ' +
  'blog blue board body bonus book booked booking born boss both box boy brand break breakfast bride ' +
  'brief bring broke broken brother budget build building bullet business busy but buy buyer by call ' +
  'called calling calm came campaign can cancel candidate cannot captain caption captions car card care ' +
  'careful case cash cat cause center certain certainly chair chance change chapter chat cheap check ' +
  'cheers chef chicken chief child children christmas church city claim class clean clear clearly ' +
  'client clinic close code coffee cold college color colour come coming comment committed common ' +
  'company compare complain complaint complete completely computer concerned concert condition ' +
  'confident confirm confused congrats congratulations considering contact content contract contractor ' +
  'conversation cook cool copy correct cost could country couple course court cover cover-letter ' +
  'covered cream create credit cup curious currently customer cut cute dad daily dance dark data date ' +
  'daughter day days dead deadline deal dealing dear dearest dearly debt december decided decision deep ' +
  'degree delivery dentist department depressed deputy description design designer desk desperate ' +
  'detail details developer diabetic did diet different difficult dimension dinner direct director ' +
  'disappointed discuss disease divorce divorced do doctor document documents does dog doing dollars ' +
  'done door dosage doubt down draft drafting dream dress drink drive driver driving dude due during ' +
  'each early earth easily easter easy eat eating edit editing editor education effect eight either ' +
  'elderly eleven else email emergency employee employer empty encouraging end engineer english enjoy ' +
  'enough enter entire environment equipment especially essay estate etc euro euros evaluate evaluation ' +
  'even evening event ever every everyone everything exam example excel excellent except excited ' +
  'exciting excuse exec executive exercise exhausted expect expecting expense expenses expensive ' +
  'experience expert explain extra eye eyes face fact failed fair fall family famous fan far farm fast ' +
  'fat father favorite favourite february feedback feel feeling fellow few fiction field fifteen fifty ' +
  'figure file fill final finally financial find finding fine finish finished fire first fish fit five ' +
  'fix flat flight floor flower fluent fly focus folks follow following food for forget form formal ' +
  'format former forty forward found four free freelance freelancer french fresh friday friend friendly ' +
  'friends from front frustrated full fully fun function funny further future game garden general ' +
  'generate gentle get getting gift girl give given glad go goal goals god going gold gone good goodbye ' +
  'google got government grade grammar grandfather grandma grandmother grandpa grateful great green ' +
  'greetings grey groom ground group grow guess guest guide guy had hair half hall hand handle happen ' +
  'happening happy hard has hate have having he head heading headline health healthy hear heard heart ' +
  'heat heavy hello help helping hence her here hers hey hi high higher him his history hoa hold ' +
  'holiday home homework honest honestly honey hope hoping hospital hot hotel hour hours house how ' +
  'however huge human hundred hungry husband i ice idea if ill illness image important in include ' +
  'including income incredibly indeed info information inquiry inside instead insurance interested ' +
  'interesting intern interview into introduction inventor investor invited invoice invoices is ' +
  'isolation issue it item its itself january job join joined joke journal july june just keep key kid ' +
  'kids kind kindest kindly kitchen knew know knowing lab lady land landlord landscaper language large ' +
  'last late later latest law lawyer lead leader leaning learn learning lease least leave leaving left ' +
  'legal less lesson let letter level library license life light like likely line link list listing ' +
  'literally little live lives living loan local located lonely long look looking lord lose loss lost ' +
  'lot love loved low lower lucky lunch machine mad made mail main major make making man manage ' +
  'management manager managing many march mark market married material math matter may maybe me meal ' +
  'mean meaning means meat medical medicine meet meeting member memo men mention menu merry message met ' +
  'middle might mild million mind mine minute minutes miss missing mister modern mom moment monday ' +
  'money month monthly months more morning mortgage most mother mountain move moved moving mr mrs ms ' +
  'much mum museum music must my myself name named near nearly need needed needs neighbor neighbour ' +
  'neither nervous never new newbie newly news next nice night nine no nobody none nope nor normal ' +
  'normally north not note notes nothing notice novel november now number numbers nurse objective ' +
  'october of off offer offering office officer official often oh ok okay old older on once one only ' +
  'open opening opinion or orange order organic original other our ours out outline outside over ' +
  'overall overdue overwhelmed owing own owner page paid pain paper paragraph parent parents park part ' +
  'partner party passed passport password past pastor patient pay paying payment payments pending ' +
  'people per perfect perfectly perhaps period person personal pet phone photo picture piece pink place ' +
  'plan planner planning plant play please pleased plus poem poetry point police policy polite poor ' +
  'popular position positive possible post power practice pregnant prepare preparing present president ' +
  'pretty previous price principal print priority private probably problem process product professional ' +
  'professor profile program programme project promised proposal prospective proud provide public ' +
  'purchase purple purpose put quality quarterly question questions quick quickly quiet quite quote ran ' +
  'range rate rather reach read reader reading ready real really reason recap receipt receive received ' +
  'recent recently recipe recipient recommend red reference refund regarding regards related ' +
  'relationship remember reminder rent repair reply report request require research resident respect ' +
  'respectfully respond response responsible rest restaurant result results resume retired return ' +
  'review rewrite rice rich right river road role room rough round rule rules run running rush sad safe ' +
  'said salary sale sales same sandwich saturday sauce save saw say saying says scared schedule school ' +
  'science script sea season seat second secret section see seem seems seen self sell seller selling ' +
  'semester send sending senior sense sent sentence september serious seriously service set seven ' +
  'several severe sex share she shift ship shipment shipping shocked shoes shop short should show ' +
  'shower shy sick side sign signature signed simple simply since sincerely single sir sister sit six ' +
  'size skills sleep slide slightly slow small smart smoke smoking so social software solo some someone ' +
  'something sometimes son song soon sore sorry sort sound south space speak special specialist speech ' +
  'spend sport spring st staff stage stand start started starting state statement station stay staying ' +
  'still stop store story straight strange street stress stressed strong struggling stuck student ' +
  'students studio study studying stuff style subject such suddenly sugar suggest suggestion summarise ' +
  'summarize summary summer sun sunday super supervisor supplier support supposed sure surgery ' +
  'surprised sweet table take taken taking talk talking target task tax taxes tea teach teacher team ' +
  'teams technical teenage tell template ten tenant tenants term terms terrible test text than thank ' +
  'thanks that the their theirs them themselves then therapist there therefore these they thing things ' +
  'think thinking third thirtieth thirty this those though thought thousand three through thursday thus ' +
  'thx ticket tidy tighten till time times tired title to today together told tomorrow tone tonight too ' +
  'took tool top topic total totally toward town toy track trainee training transcript translate ' +
  'translation travel treatment tree trip trouble true trust try trying tuesday turn turning twelve ' +
  'twenty twice two type typo uncle under understand unemployed unfortunately unhappy uni union unit ' +
  'university unless unsure until unwell up update upset urgent us use used user using usual usually ' +
  'vacation valid value various vegan vegetarian vendor version very via video view visa visit visiting ' +
  'voice volunteer wait waiting walk wall want wanted wants war warm warning was watch water way we ' +
  'wear weather web website wedding wednesday week weekend weekly weeks weird welcome well went were ' +
  'west what whatever when where whether which while white who whole whom whose why widow widowed ' +
  'widower wife will willing win window wine winter wise wish with within without woman women wonder ' +
  'wonderful wondering word words work worked worker working workshop world worried worry worse worst ' +
  'worth would write writer writing written wrong wrote xoxo yeah year yearly years yellow yep yes ' +
  'yesterday yet yo you young younger your yours yourself youth'
).split(/\s+/));
