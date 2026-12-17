/*
 * Common first names in Canada and the US, used by R.O.S.E. Shield to guess at names that
 * aren't on the visitor's own list (engine.js, the "guessed name" check). Copied to
 * extension/lib by extension/copy-shared.py. Edit it here, then run that script.
 *
 * Written by hand on 2026-12-16 (the user chose no downloads, so no government name data is used).
 * It covers common names across ages and backgrounds, but it is far from complete.
 *
 * Left out on purpose: first names that are also everyday words or months, which would make
 * Shield ask about ordinary text (April, May, June, August, Will, Grace, Hope, Faith, Joy,
 * Art, Rose, Summer, Dawn, Autumn, Destiny, Harmony, Chase, Hunter, Royal, King, Major, Paris).
 *
 * Lower case. A name with accents is listed with and without them.
 */
window.ROSE_FIRST_NAMES = new Set((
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
  // Names used for anyone
  'alex casey dana jordan kelly kim leslie morgan pat riley robin taylor'
).split(/\s+/));
