// Names findprivate.ts knows. It cannot know them all, which is why the page shows what it will send before it does.
const list = (s: string): Set<string> => new Set(s.trim().split(/\s+/));

/** First names that are hardly ever anything else. */
export const FIRST = list(`
aaliyah aaron abby abdul abdullah abigail abraham ada adam adele adelaide adele aditi aditya adrian adriana adrienne agnes ahmad ahmed aidan aiden aileen aisha akash akira alan alana albert alberto alejandra alejandro
alessandra alessandro alex alexa alexander alexandra alexandre alexei alexis alfonso alfred alfredo ali alice alicia alina alisha alison allan allen allison alma alonso alvaro alvin alyssa amanda amara amelia amina amir amit amy
ana anais anastasia anders andre andrea andreas andrei andres andrew andrzej andy angela angelica angelina angelo angie angus anika anil anita anja ankit ann anna annabelle anne annette annie anthony antoine antonia antonio anton anya
aoife april ariana ariel arjun arlene armando arnold arthur arturo arun aryan asha ashley ashok astrid athena aubrey audrey august aurora ava avery axel ayesha aylin ayumi
barbara barry bartosz beatrice beatriz becky belinda ben benedict benjamin bernadette bernard bernardo bernice bertha beth bethany betsy betty beverly bianca bjorn bobby boris brad bradley brandon brandy brenda brendan brent brett
brian briana brianna bridget brittany brooke bruce bruno bryan bryce bryony byron
caitlin caleb callum calvin cameron camila camille candice carl carla carlo carlos carmen carol carole caroline carolyn carrie casey cassandra cassidy cassie catalina caterina catherine cathy cecilia cedric celeste celia celine cesar
chandra chantal charlene charles charlie charlotte chelsea cheng cheryl chidi chinedu chiara chloe chris christa christina christine christoph christophe christopher christy cindy claire clara clarence clarissa clark claude claudia claudio
clayton clement clifford clinton clyde cody colette colin colleen connie connor conor conrad constance corey corinne cornelius cory courtney craig cristian cristina curtis cynthia cyrus
daisuke damian damien damon dan dana daniel daniela daniele danielle danny daphne darius darlene darrell darren darryl daryl dave david davide deanna debbie deborah debra declan deepak deepika deirdre delia demetrius denise dennis derek
derrick desmond devin devon dexter diana diane diego dieter dimitri dina dinesh dmitri dmitry dolores dominic dominik dominique donald donna donovan dora doreen doris dorothy doug douglas duncan dustin dwayne dwight dylan
eamon earnest ebony eddie edgar edith edmund eduardo edward edwin eileen elaine eleanor elena eleni eli elias elijah elisa elisabeth elise eliza elizabeth ella ellen ellie elliot elliott elsa elsie elvira emeka emil emilia emilie emilio
emily emma emmanuel enrico enrique eric erica erich erick ericka erik erika erin ernest ernesto esteban estelle esther ethan etienne eugene eugenia eunice eva evan evangeline eve evelyn ezekiel ezra
fabian fabio fabiola farah fatima federica federico felicia felicity felipe felix fernanda fernando fiona flavia florian francesca francesco francine francis francisco franco francois frankie franklin franz fred freda freddie frederick
frederik frieda fumiko
gabriel gabriela gabriella gabrielle gareth garrett gary gavin geert gemma genevieve geoffrey george georgina gerald geraldine gerard gerardo gerhard gertrude giancarlo gianna gilbert gillian gina giorgio giovanna giovanni gisela
giselle giulia giuseppe gladys glenda glenn gloria gonzalo gordon graham greg gregor gregory greta gretchen guadalupe guido guillaume guillermo gustavo gwen gwendolyn
habib hailey hakim hamid hamza hana hanna hannah hans harald harold harriet harris harrison harry haruka haruki harvey hassan hayden hayley hazel hector heidi heinrich helen helena helene helga henri henrietta henrik henry herbert herman
hernan hideo hilary hilda hiroshi homer horace howard hubert hugh hugo humberto hussein
ian ibrahim ida ifeoma ignacio igor ilona imani imogen imran ines ingrid ioana irene irina isaac isabel isabella isabelle isaiah ismael ismail israel ivan ivana ivonne
jacek jackie jacob jacqueline jacques jaime jake jakob jakub jamal james jamie jamila jan jana jane janelle janet janice janine jared jasmin jasmine jason javier jayden jayne jean jeanette jeanne jeff jeffery jeffrey jelena jenna jennifer
jenny jens jeremiah jeremy jermaine jerome jerry jesse jessica jessie jill jillian jim jimena jimmy joachim joan joana joanna joanne joaquin jocelyn jodie joe joel joey johan johann johanna johannes john johnny jon jonah jonas jonathan
jorge josefina joseph josephine josh joshua josie joyce juan juanita judith judy julia julian juliana julie juliet juliette julio julius jun junaid jurgen justin justine
kaitlyn kamal kamala karen karim karin karina karl karla katarina kate katelyn katerina kathleen kathryn kathy katie katrina kavita kayla keiko keith kelly kelsey kelvin ken kendall kendra kenji kenneth kenny kerry kevin khalid kiara
kieran kim kimberly kiran kirsten kirsty klaus kofi krista kristen kristin kristina kristine kristof krystal krzysztof kumar kunal kurt kwame kyle kyra
lakshmi lamar lara larissa larry lars latoya laura lauren laurence laurent laurie lawrence layla leah leandro leila lena leo leon leona leonard leonardo leonie leroy leslie leticia levi lewis liam lidia lila lillian lina linda lindsay
lindsey linnea lionel lisa lizzie lloyd logan lois lola lorena lorenzo loretta lori lorraine louis louisa louise lourdes luca lucas lucia luciana luciano lucie lucille lucy ludwig luigi luis luisa lukas luke luna luther lydia lyle lynn
lynne
mabel mackenzie maddie madeleine madeline maeve magdalena magnus mahmoud maja malcolm malik mallory mandy manish manoj manuel manuela marc marcel marcela marcella marcelo marcia marcin marco marcos marcus margaret margarita margot
marguerite maria mariah mariam marian mariana marianne maribel marie mariko marilyn marina mario marion marisa marisol marjorie marko marlene marlon marsha marta martha martin martina marvin mary maryam masako mateo mateusz mathew
mathias mathieu matilda matt matteo matthew matthias matthieu maureen maurice mauricio maurizio maxim maxime maximilian maxine maya megan mehdi mehmet mei melanie melinda melissa melvin mercedes meredith michael michaela michal michel
michele michelle miguel mihai mika mike mikhail mila milan milena mildred milton mina minh miranda miriam misty mitchell mohamed mohammad mohammed mohan moira mollie molly mona monica monique morgan morris moses muhammad muriel murray
mustafa myra myriam myrtle
nadia nadine nadja nancy naomi natalia natalie natasha nathalie nathan nathaniel naveed neal ned neha neil nelson nestor ngozi niamh nicholas nick nicola nicolas nicole nicoletta nigel nikhil niklas nikola nikolai nikolaos nils nina
nisha noah noel noelle noemi nora norma norman nuno nuria
octavia olaf oleg olga olivia oliver olivier olumide omar oscar osman oswald otis otto owen
pablo pamela paola paolo patrice patricia patrick patsy patti paul paula paulina pauline paulo pavel pawel pedro peggy penelope percy perry pete peter petra philip philippa philippe phillip phoebe phyllis pierre pietro piotr pooja prakash
pranav prashant preeti priscilla priya
quentin quincy quinn
rachel rafael raghav rahul raj rajesh rajiv ralph ramona ramon randall randy raphael raquel rashid raul ravi raymond rebecca reggie regina reginald reinhard rekha rene renata renee reza rhonda ricardo riccardo richard rick ricky
rita rob robert roberta roberto robyn rocco roderick rodney rodolfo rodrigo roger rohan rohit roland rolf roman romeo ronald ronan ronnie rory rosa rosalie rosalind rosario roseanne rosemary rosie ross roxanne ruben rudolf rudy
rufus rupert russell ruth ryan ryo
sabine sabrina sadie saeed sakura salma salvador salvatore sam samantha samir samuel sandeep sandra sanjay santiago sara sarah sasha saskia satoshi saul scott sean sebastian selena selma serena serge sergei sergey sergio seth shane
shannon sharon shaun shawn sheila shelby sheldon shelley sherry shirley shreya siddharth sidney siegfried sienna sigrid silas silvia simon simona simone siobhan sofia sofie sonia sonja sonya sophia sophie soren spencer stacey stacy
stan stanley stefan stefania stefanie stella stephan stephanie stephen steve steven stewart stuart sumit sunil suresh susan susana susanna susanne suzanne sven svetlana sylvester sylvia sylvie
tabitha takashi takeshi tamara tamika tammy tania tanisha tanya tara tariq tasha tatiana tatyana ted terence teresa terrance terrence terri terry tessa thaddeus thandi thelma theo theodora theodore theresa therese thierry thomas tiffany
tim timothy tina tobias toby todd tom tomas tomasz tommy toni tony tonya tracey traci tracy travis trevor tricia trisha tristan trudy tyrone
ulrich ulrike uma ursula
valentina valentino valeria valerie vanessa vera vernon veronica vicki vicky victor vijay vikram vince vincent vincenzo viola vikas violeta vivian viviana vivienne vladimir
wallace walter wanda wayne wendell wendy wesley wilbur wilfred wilhelm willa willard william willie wilma winifred winston wojciech wolfgang
xavier xiaoming ximena
yasmin yasmine yolanda yoko yosef yuki yuri yusuf yvette yvonne
zachary zahra zainab zara zeynep zoe zofia zoltan zsofia
`);
FIRST.delete('april');
FIRST.delete('august');

/** First names that are words or places too: somebody when a family name follows. */
export const MAYBE = list(`
amber angel art august austin autumn blair blake brook brooklyn carolina carson carter chad chase chester christian clay cliff cooper coral crystal daisy dale dallas dawn dean drew earl eden ellis faith finn florence forrest frank gene
georgia glen grant grey hank harper heath heather henri holly hope houston hunter iris ivory ivy jack jackson jade jay jesus jewel jordan jose jude june justice kai kent kerr king kit lance lane lee lily lincoln lou mack madison
major mason max melody mercy mick miles nat nevada olive page paige paris parker pat pearl penny phil porter presley ray reed reese reid rex rich river robin rod ron rosa rose rowan roy ruby rusty sage sal sandy savannah shay sky
skye sterling stone storm sue summer sunny sydney taylor tate trinity troy tyler val vaughn victoria vince violet virginia wade warren webb wren zion
`);
/** Words first and names second: somebody only before a family name that is known. */
export const RARELY = list('art bill chase claude eve faith grace grant hope joy june april may august mark mercy price rich sue will guy pat ray major king justice page lane rose stone storm summer autumn dawn max');

export const LAST = list(`
adams adebayo aguilar ahmed akhtar alexander ali allen alvarez anderson andersson andrews armstrong arnold bailey baker banerjee barnes bauer becker bell bennett bergman bianchi black boyd bradley brooks brown bryant burns butler
campbell carlson carpenter carroll carter castillo chan chang chavez chen cheng cho choi chopra chung clark cohen cole coleman collins cook cooper costa cox crawford cruz cunningham da cunha daniels das davis dawson delgado diaz dixon
dubois duncan dunn dupont edwards eriksson espinoza evans fernandez ferrari ferreira fischer fisher fleming flores ford foster fox freeman garcia gardner garza gibson gomez gonzales gonzalez gordon graham grant gray green griffin gupta
gutierrez hall hamilton hansen harper harris harrison hart harvey hassan hawkins hayes henderson henry hernandez herrera hicks hill hoffmann holmes hopkins hossain howard hudson huang hughes hunt hunter hussain ibrahim ivanov
jackson jacobs james jansen jensen jenkins jimenez johansson johnson johnston jones jordan joshi jung kaiser kang kapoor kaur keller kelly kennedy khan kim klein knight koch kowalski kumar lambert larsen larson lee lewis li liang lim
lin liu lopez ma marshall martin martinez mason matthews mccarthy mccoy mcdonald mehta mendez mendoza meyer miller mills mitchell mohamed moore morales moreau moreno morgan morris morrison mueller muller murphy murray myers nakamura
nelson nguyen nielsen nowak nunez o'brien o'connor o'neill obi okafor oliveira olson ortiz osei owens palmer parker patel patterson payne pereira perez perkins perry peters petersen peterson pham phillips pierce popescu porter powell
price rahman ramirez ramos rao reddy reed reid reyes reynolds rice richards richardson rivera roberts robertson robinson rodriguez rogers romano romero rosenberg ross rossi russell ruiz ryan sanchez sanders santiago santos sato
schmidt schneider schulz schwartz scott shah shapiro sharma shaw silva simmons simpson singh smith snyder soto spencer stephens stevens stewart stone sullivan suzuki tan tanaka taylor thomas thompson torres tran tucker turner vargas
vasquez wagner walker wallace walsh wang ward warren washington watanabe watkins watson weaver webb weber weiss welch wells west wheeler white williams williamson willis wilson wong wood woods wright wu xu yamamoto yang yilmaz young yu
zhang zhao zhou zhu zimmerman
holloway raman duval mensah lindqvist nilsson novak horvat popov petrov sokolov haddad chaudhary kobayashi takahashi fernandes almeida ribeiro esposito conti greco krueger vandenberg visser dekker
`);

/** Words that begin with a capital and are nobody: what a letter, a contract or a form is full of. */
export const NOBODY = list(`
a about above accident account act action additional address after agreement all also amendment amount an and annex annual any apartment appendix applicable application approval are arrears article as at attachment attorney authority avenue
balance bank bay beach before below benefit benefits best between bill board body bonus both boulevard branch building business but by
c c.o call can cancellation card care case cc center central centre certificate chapter check city claim class clause clinic code commission committee common company compensation condition conditions confidential confidentiality contact
contract copy corporation costs could council county court covenant credit creek customer
damage damages data date day days dear debt december default definitions deliverables deliver delivery department deposit description did direct director disclosure dispute district division do document does draft drive due during duties
each earth east effective either electronic email emergency employee employer employment end enclosed entire entry equipment estate event every evidence except exhibit expense expenses expiration extension
facility february federal fee fees final financial first five for force form four friday from full fund further
general generally good goods governing government grand great gross group guarantee guarantor guest guide
had has have he health heights hello help her here high hill his holder holiday home hospital hour hours house how however human
i id if important in inc income incorporation indemnification indemnity information initial insurance insured intellectual interest into introduction invoice is island it item items its
january job july june just
key kind
lake landlord last late law laws lease leave legal lessee lessor let letter liability license limitation limited line list llc loan local location long ltd
mail maintenance make management manager march market material materials maximum may me medical member meeting memorandum mental minimum miscellaneous monday money month monthly months more mortgage most mountain mr mrs ms must my
name national net new next night no non north not note notes notice november now number
obligations occupancy october of offer office officer old on once one only operations option or order original other our out over overtime own owner
page paid parish park parking part parties party patient pay payable payment payments payroll penalties per performance period permitted person personal pet pets phase phone place plan please point policy port possession post practice
premises president prevailing primary principal prior privacy private procedure process product products program project property provided provision provisions public purchase purpose
quarter question questions
rate re real reason receipt received record records reference refund regarding regards registration regulation regulations relationship release remedies renewal rent repair repairs report representation request required requirements
resident residential resolution respect response responsibilities responsibility result results retirement return returns review ridge right rights river road room royal rule rules
safety saint salary sale sales same san santa saturday schedule school second section security see seller september services service settlement severability severance shall she should show sick signature signed since sincerely sir site
social solicitation some south special st state statement states status stock stop street subject such suite sunday supplier supervisor support
table take tax taxes team telephone tenant tenants term terminate termination terms test thank thanks that the their then there therefore these they third this those three through thursday time title to today together total town trade
training transfer treatment trial trust tuesday two type
under undersigned union unit united university unless until up upon us use utilities utility
vacation valley vehicle vendor vice village violation visit
wage wages waiver warranties warranty was water we wednesday week weekly welcome well were west what when where whereas whether which while who whom why will wire with within without witness work workers works would written
year years yes yet you your yours
zone
ach autopay conf confirmation deposit pmt pos purchase recurring withdrawal
animal auto blood business capital car children community control elementary food focus graduate investment life middle peer renters savings travel veterinary women working
`);
