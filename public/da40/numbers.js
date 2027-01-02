'use strict'
// Numbers and checks for every lab. The portal shows them beside an open lab and on the page #numbers.
// At the end of the file: window.trip, the steps of one flight for the page #flight. path names a maneuver of maneuvers.js.
//
// To correct a value, edit it here and commit. Nothing has to be rebuilt.
//
//   lab id: {
//     limits: [ [title, source, rows] ]
//     checks: [ [title, source, steps or rows] ]          normal operation
//     fails:  [ [title, source, steps or rows, memory] ]  what to do when it fails
//   }
//   rows    [name, value] or [name, value, scale]. For values and rules.
//   steps   plain texts in the order in which they are done. They get numbers on screen.
//   memory  how many of the first steps are memory items. Leave it out if the list has none.
//   source  [document, page]. The tag [UNVERIFIED — check …] is added to every source on screen.
//   scale   numbers and colours in turn: [0,'red',25,'green',95]. '' leaves a stretch without colour.
//   table   {head: [corner, columns …], rows: [ [name, value, value …] ]} instead of rows, for values by mass.
//
// Order of trust: the school's procedures, the flight manual and its supplements, the maintenance manual.
// Call the school only "the school". A list used by more than one lab stands once, at the top.

// A step of window.trip names its page in the school's procedures, or [document, page] for another document.
// SCHOOL is the edition of 1 December 2025. Its pages are the printed ones. The current flight manual overrides it.
// G1000 is the supplement of this aircraft (software 0321.23). OLDER is the earlier edition with the same values.
// Its page numbers stand here until somebody looks up the pages in the edition of the aircraft.
const SCHOOL='School procedures Rev. 5',TRAINING='School training manual Rev. 10',FLIGHT='Flight manual Rev. 10',G1000='G1000 supplement 190-00492-11 Rev. 8',OLDER='G1000 supplement 190-00303-02 Rev. 13',LYCOMING='Lycoming 60297-36',MAINT='Maintenance manual',TYPE='EASA type certificate',HANDBOOK='FAA pilot handbook'

// ------------------------------------------------------------------ numbers used by several labs
const RPM=['RPM','500 to 2,700',[500,'green',2700,'red',3000]]
const OIL_PRESSURE=['Oil pressure','55 to 95 PSI',[0,'red',25,'yellow',55,'green',95,'yellow',98,'red',115]]
const OIL_HEAT=['Oil temperature','149 to 230 °F',[100,'',149,'green',230,'yellow',245,'red',260]]
const HEAD=['Cylinder head','150 to 475 °F',[60,'',150,'green',475,'yellow',500,'red',560]]
const FUEL_PRESSURE=['Fuel pressure','14 to 35 PSI',[0,'red',14,'green',35,'red',45]]
const engineBands=['Normal range on the engine display',[G1000,'p.2-1 to 2-7'],[RPM,OIL_PRESSURE,OIL_HEAT,HEAD,FUEL_PRESSURE,['Fuel flow','1 to 20 US gal/h',[0,'',1,'green',20]]]]
const starter=['Starter',[SCHOOL,'p.78 to 82'],[['Longest try','10 s'],['Pause between tries','20 s'],['Pause after 6 tries','30 min'],['Oil pressure in the green','within 15 s, or switch the engine off'],['Cold or warm engine','no document gives a temperature. Ask your instructor']]]
// The tape and the standby indicator have different lower limits. Both documents are right for their instrument.
const speeds=['Speed tape of the G1000',[G1000,'p.2-1 to 2-7'],[
 ['Indicated airspeed','up to 178 KIAS',[20,'red',53,'yellow',58,'both',91,'green',129,'yellow',178,'red',200]],
 ['Red and yellow at the bottom','close to the stall'],['Flaps T/O','108 KIAS'],['Flaps LDG','91 KIAS, end of the white band'],['Rough air','129 KIAS'],['Never exceed','178 KIAS']]]
const standbySpeeds=['Standby airspeed indicator',[FLIGHT,'p.2-4'],[
 ['Indicated airspeed','up to 178 KIAS',[40,'',49,'white',52,'both',91,'green',129,'yellow',178,'red',200]]]]
const byMass=['Speeds in KIAS for your mass',[SCHOOL,'p.5, 8, 30, 69'],{
 head:['Mass in lb','1,874','2,205','2,535','2,646'],
 rows:[
  ['Climb, flaps T/O',54,60,66,67],
  ['Climb, flaps UP',60,68,73,76],
  ['Approach, flaps LDG',58,63,71,73],
  ['Glide, flaps UP',60,68,73,76],
  ['Engine failure, flaps T/O',59,66,72,74]]}]
const otherSpeeds=['Other speeds of the school',[SCHOOL,'p.18, 88, 95'],[['Rotate','59 KIAS'],['Approach at 2,407 lb','67 KIAS'],['Restart in flight','80 KIAS']]]
// The simulator flies the same seven conditions: `poses` in labs/cockpit/console.js.
const power=['Pitch and power',[TRAINING,'p.170 to 171'],{
 head:['MAP in inHg','Pitch','RPM','MAP','KIAS'],
 rows:[
  ['Climb above 1,000 ft','+6.5°','2,400','full',76],
  ['En-route','+1°','2,400','21.5–22.5',115],
  ['Airwork, downwind','+2°','2,400','19.5',100],
  ['Steep turn','+2.5°','2,400','22–23',100],
  ['Slow flight, LDG','+3°','2,400','19–20',60],
  ['Descent, flaps UP','−2.5°','2,400','14',100],
  ['Final, LDG, 2,646 lb','−2.5°','2,700','16',73]]}]
const glideRatio=['Glide ratio',[SCHOOL,'p.30'],[['Propeller windmilling','8.8 : 1, or 1.45 NM for each 1,000 ft'],['Propeller stopped','10.3 : 1, or 1.70 NM. Not always possible at a safe speed']]]
const cruise=['Cruise',[SCHOOL,'p.90 to 92'],[['RPM','1,800 to 2,400'],['Cylinder head','150 to 400 °F, in fast cruise 435 °F at most'],['Oil temperature','165 to 220 °F, not below 180 °F for long'],['Cooling of the cylinders','50 °F per minute at most']]]
const mixture=['Mixture in cruise',[SCHOOL,'p.92'],[['Best economy, up to 75 %','lean slowly until the engine runs rough, then forward until it is smooth. The EGT is at its peak'],['Best power','from there enrich until the EGT is 100 °F lower'],['Before more power','mixture slowly RICH first']]]

// ------------------------------------------------------------------ normal steps used by several labs
const climb=['Take-off and climb',[SCHOOL,'p.87 to 89'],['Throttle MAX: 2,680 ± 20 RPM. Less, or rough: abort','Rotate at 59 KIAS, climb at 67 KIAS (2,646 lb, less when lighter)','Above 400 ft: flaps UP, 76 KIAS','From 1,000 ft above the ground: 2,400 RPM, electric fuel pump OFF','From 5,000 ft density altitude: pump ON, lean to keep the EGT']]
const landing=['Before landing',[SCHOOL,'p.94 to 95'],['Fullest tank, landing light ON','Below 108 KIAS: flaps T/O','Electric fuel pump ON, mixture RICH, RPM lever HIGH RPM','Below 91 KIAS: flaps LDG','Approach speed for your mass']]
const shutdown=['Shutdown',[SCHOOL,'p.97'],['Parking brake set, avionics master OFF','1,000 RPM','Ignition OFF until RPM drops, then BOTH at once: grounding check','Mixture LEAN: the engine stops','Ignition OFF, key out, lights OFF','Listen on 121.5 MHz: the emergency transmitter must be silent','Master switch OFF']]

// ------------------------------------------------------------------ failures used by several labs
// The lists with memory items are those of the quick action index, p.1 of the school's procedures.
const groundProblem=['Engine problem on the ground',[SCHOOL,'p.6'],['Throttle IDLE','Brakes as needed','Switch the engine off, or find the cause','Oil pressure below the green: engine off at once','Not solved: do not fly'],3]
const abort=['Engine problem, still enough runway',[SCHOOL,'p.7'],['Throttle IDLE, land straight ahead','On the ground: brakes as needed','A collision is likely and you have time: fuel selector OFF, mixture LEAN, ignition OFF, master switch OFF'],3]
const takeoffFailure=['Engine fails after lift-off',[SCHOOL,'p.8'],['59 to 74 KIAS for your mass. Below a safe height: straight ahead, do not turn back','Check the selected tank','Electric fuel pump ON','Ignition BOTH','Throttle MAX, RPM lever HIGH RPM','Mixture RICH, leaner above 5,000 ft','Alternate air OPEN'],7]
const restart=['Engine stops, propeller turns',[SCHOOL,'p.18'],['80 KIAS','Fullest tank','Ignition BOTH','Mixture as the altitude needs it','Electric fuel pump ON','Alternate air OPEN','No start: mixture LEAN','Mixture slowly forward until the engine starts','Still no start: flaps UP, glide speed, emergency landing'],8]
const restartStopped=['Engine stops, propeller stands still',[SCHOOL,'p.21'],['80 KIAS','Electrical equipment OFF','Avionics master OFF','Battery ON','Check the mixture','Check the fuel selector','Electric fuel pump ON','Alternate air OPEN','Ignition START','Above about 130 KIAS the propeller starts to turn by itself, ignition BOTH. This costs 1,000 ft or more'],9]
const glide=['Glide',[SCHOOL,'p.30'],['Flaps UP','60 to 76 KIAS for your mass'],2]
const emergencyLanding=['Landing without engine',[SCHOOL,'p.31'],['Choose a field. No level one: land uphill','Mind the wind','Fly a short circuit and look for obstacles','60 to 76 KIAS for your mass','Time left: tell ATC','Fuel selector OFF','Sure to reach the field: flaps LDG, harnesses tight. Time left: ignition and master OFF','Touch down as slowly as possible'],8]
const rough=['Engine runs rough',[SCHOOL,'p.9'],['60 to 76 KIAS for your mass','Electric fuel pump ON, check the tank','Check the engine instruments','Check throttle and RPM lever','Mixture for smooth running','Alternate air OPEN','Ignition BOTH','Try other settings of throttle, RPM and mixture','Not enough power: emergency landing']]
const oilLow=['Low oil pressure',[SCHOOL,'p.10'],['Check the warning and the oil temperature','Temperature normal, no warning: probably the indication. Keep watching both','Temperature rising or a warning: least power that keeps you flying, land as soon as possible, expect the engine to fail','Near zero with vibration, noise, smoke or oil loss: shut down, emergency landing']]
const headHot=['Cylinder head in the yellow or above',[SCHOOL,'p.13'],['Check the mixture. Enrich it if necessary','Check the oil temperature. If it is high too, check the oil pressure','Oil pressure low: go to the low oil pressure steps','Oil pressure green: less power','No improvement: nearest suitable airfield. Be ready for an emergency landing']]
const oilHot=['High oil temperature',[SCHOOL,'p.12'],['Compare cylinder head and exhaust gas temperature','Both normal: probably the indication. A steady 26 °F or 317 °F means a failed sensor','One is high too: check the oil pressure. Low: go to the low oil pressure steps','Oil pressure green: enrich the mixture if necessary, less power','No improvement: nearest suitable airfield']]
const rpmHigh=['RPM too high',[SCHOOL,'p.14'],['Check the friction of the levers','Check the oil pressure. Low: the propeller goes to high RPM. Set RPM with the throttle','Oil pressure normal: pull the RPM lever back and listen','You hear RPM fall, but the display does not change: the indication is wrong','You hear no change: the governor has failed. Set RPM with the throttle']]
const rpmLow=['RPM too low',[SCHOOL,'p.15'],['Electric fuel pump ON, check the tank','Friction of the levers tight enough','RPM lever HIGH RPM, and listen','You hear RPM rise, but the display does not change: the indication is wrong','You hear no rise: the governor has failed. Set RPM with the throttle, nearest suitable airfield']]
// When fuel, weather or nightfall make it dangerous to fly on, and the engine still runs.
const fieldLanding=['Precautionary landing',[SCHOOL,'p.48 to 49'],['Fuel, weather or nightfall make it dangerous to fly on: decide early','Choose a field. No level one: land uphill','Mind the wind','Fly over the field at a safe height if you can. Look for obstacles','60 to 76 KIAS for your mass','Tell ATC','Final: flaps LDG, harnesses tight','Touch down as slowly as possible','A collision is likely and you have time: fuel selector OFF, ignition OFF, master switch OFF']]
// A message of the G1000 is missing or seems wrong.
const message=['A message and the gauges disagree',[SCHOOL,'p.46'],['A message appears: act as if it is true','A gauge looks wrong, but no message shows: compare it with the other engine and fuel values','You cannot rule it out: act as if it is true']]
const cables=['A lever cable breaks',[SCHOOL,'p.19 to 20'],[['Mixture','keep your altitude to the nearest airfield. In the descent, test more power. A go-around may be impossible'],['Throttle','set the power with the RPM lever. Land with the engine shut down'],['RPM lever','set the power with the throttle. Land normally']]]
const vapour=['Vapour lock on the ground',[SCHOOL,'p.84 to 85'],['Signs: idle RPM and fuel flow wander, the engine answers slowly or stops at idle','1,800 to 2,000 RPM for 1 to 2 minutes','Throttle IDLE: it must run smoothly','1,200 RPM, lean for the highest RPM','Just before take-off: take-off mixture, full throttle for 10 s']]
const breakers=['A circuit breaker is out',[SCHOOL,'p.iv'],['In flight: leave it out','Only if safety needs that system: wait at least 2 minutes, then reset it once','On the ground: reset it only after maintenance']]
const noPower=['Alternator failure in flight',[SCHOOL,'p.37'],['Circuit breakers in','ALT switch OFF, then ON','Still failed: ESS BUS ON','Pull the transponder breaker','Switch off what you do not need','Land within 30 minutes','Attitude on the PFD lost: HORIZON EMERGENCY ON']]
const groundPower=['Alternator warning on the ground',[SCHOOL,'p.38, 51'],['1,200 RPM. At idle the warning can come without a failure','Electrical equipment OFF','Check the ammeter','It still flashes and reads zero: end the flight preparation']]
const smoke=['Electrical fire in flight',[SCHOOL,'p.27 to 28'],['HORIZON EMERGENCY ON','Master switch OFF','Cabin heat OFF','Emergency windows open if required','Fly by the standby instruments','Land as soon as possible','You need equipment, first try: battery ON, ESS BUS ON','Smoke stays, second try: ALT ON, ESS BUS OFF, pull the breakers BATT and ESS TIE'],6]
const engineFire=['Engine fire in flight',[SCHOOL,'p.26'],['Cabin heat OFF','Choose a field','Sure to reach it: fuel selector OFF','Throttle MAX','Electric fuel pump OFF','Master switch stays ON','Emergency windows open if required','Emergency landing without engine'],8]
const startFire=['Engine fire during the start',[SCHOOL,'p.22'],['Fuel selector OFF','Cabin heat OFF','Brakes','Aircraft has stopped: throttle MAX','Master switch OFF','Engine has stopped: ignition OFF','Canopy open','Leave the aircraft at once'],8]
const takeoffFireStop=['Fire at take-off, still enough runway',[SCHOOL,'p.24'],['Throttle IDLE','Cabin heat OFF','Brakes: stop the aircraft','Then the steps for a fire on the ground'],4]
const takeoffFireFly=['Fire at take-off, too late to stop',[SCHOOL,'p.25'],['Cabin heat OFF','Fly a short circuit and land on the airfield','59 to 74 KIAS for your mass. Below a safe height: straight ahead','High enough to reach the field: fuel selector OFF','Electric fuel pump OFF','Cabin heat OFF','Master switch OFF','Emergency windows open if required','Landing without engine. With these flaps it gets longer'],9]
const groundFire=['Electrical fire on the ground',[SCHOOL,'p.23'],['Master switch OFF','Throttle IDLE','Mixture LEAN','Ignition OFF','Canopy open','Leave the aircraft at once'],6]
const displays=[
 ['A display goes dark',[SCHOOL,'p.43'],['Push the red DISPLAY BACKUP button. It must stand OUT, also when the backup display came by itself','Fly with the display that works. It shows flight and engine data together','Normal mode again: one try at most, button IN']],
 ['Attitude or heading lost',[SCHOOL,'p.44'],['Use the standby attitude indicator, the compass and the map','The course pointer now points straight up. Set the course in its window']],
 ['Air data lost',[SCHOOL,'p.44'],['Use the standby airspeed indicator and altimeter','True airspeed, outside temperature and wind are lost too','Land as soon as practical']],
 ['Engine data lost',[SCHOOL,'p.45'],['Set the power by lever position, engine sound and airspeed','Watch the other indications','Take the fuel flow from the tables of the flight manual']]
]
const hot=['A fan fails or a unit gets too hot',[SCHOOL,'p.59 to 61'],[['FAN FAIL on the ground','no take-off at night or in instrument conditions'],['PFD OVERHEAT','compare with the standby instruments. If they differ: DISPLAY BACKUP, pull the PFD breaker'],['MFD OVERHEAT','DISPLAY BACKUP, compare both displays'],['GIA OVERHEAT','transmit as little as possible. Both units: land as soon as practical']]]
const icing=['Ice',[SCHOOL,'p.35'],['Leave the icing area','Pitot heat ON, cabin heat ON, air to the canopy','Raise RPM: less ice on the propeller','Alternate air OPEN','Emergency windows open if required','PITOT FAIL: alternate static OPEN, emergency windows closed']]

// ------------------------------------------------------------------ labs
window.sheets={
 compartment:{
  limits:[
   ['Engine installation',[MAINT,'71-20-00 p.1'],[['Firewall attachment pads','5'],['Rubber shock mounts','4']]],
   ['Air intake',[MAINT,'71-60-00 p.1'],[['Alternate air ports','6'],['Filter element','Paper']]],
   ['IO-360-M1A drive ratios',[LYCOMING,'p.9 to 10'],[['Propeller to crankshaft','1 to 1'],['Alternator to crankshaft','3.200 to 1']]]],
  checks:[],fails:[]},
 engine:{
  limits:[
   ['Lycoming IO-360-M1A',[LYCOMING,'p.9'],[['Power','180 hp at 2,700 RPM'],['Firing order','1 – 3 – 2 – 4'],['Spark','25° before top dead centre'],['Displacement','361 in³'],['Compression','8.5 : 1']]],
   engineBands,cruise],
  checks:[mixture,shutdown],
  fails:[groundProblem,abort,takeoffFailure,restart,rough,engineFire,cables]},
 starting:{
  limits:[starter],
  checks:[
   ['Cold engine',[SCHOOL,'p.78 to 79'],['Strobe light ON','Electric fuel pump ON. Listen for it','Throttle 3 cm open','Mixture RICH for 3 to 5 s, then LEAN','Throttle back to 1 cm','Electric fuel pump OFF','Ignition START','Engine fires: mixture rapidly RICH, 1,000 RPM','Oil pressure green within 15 s, then lean as needed','ALT switch ON, check the ammeter']],
   ['Warm engine',[SCHOOL,'p.80 to 81'],['As above, but mixture RICH for only 1 to 3 s','Throttle stays at 3 cm']],
   ['Start with external power',[SCHOOL,'p.57 to 58'],['Best below 0 °C (32 °F). With an empty battery: no IFR flight, charge the battery first','A trained person works the power unit, clear of the propeller','Avionics master OFF, ESS BUS OFF','External power connected, then BAT switch ON','Test the annunciators. Fullest tank','Normal start','External power off, close its panel','Check the ammeter. ALT switch OFF: it falls. ALT switch ON']]],
  fails:[
   ['Flooded engine',[SCHOOL,'p.81 to 82'],['Strobe light ON, electric fuel pump OFF','Mixture fully LEAN, throttle half open','Ignition START','Engine fires: throttle toward IDLE, mixture rapidly RICH, 1,000 RPM','Oil pressure green within 15 s','ALT switch ON, check the ammeter']],
   ['Starter does not disengage',[SCHOOL,'p.39'],['Sign: the starter message stays on after the start','Throttle IDLE','Mixture LEAN','Ignition OFF','Master switch OFF. End the flight preparation']],
   startFire,groundFire]},
 induction:{
  limits:[['Alternate air',[OLDER,'p.21, 27, 37'],[['Start and take-off','CLOSED'],['Ice, or manifold pressure drops','OPEN'],['Lever','left of the centre console, pull = OPEN']]]],
  checks:[['Alternate air CLOSED',[SCHOOL,'p.76, 86'],['Before the start','Again at the end of the run-up, at 1,000 RPM']],mixture],
  fails:[icing,rough,vapour]},
 fuel:{
  limits:[
   ['Tanks',[FLIGHT,'p.7-26 to 7-31'],[['Capacity','20.6 US gal each side'],['Unusable','0.5 US gal each side'],['Gauge shows','17 US gal at most'],['Low fuel caution','below 3 ± 1 US gal'],['Grade','100LL, blue'],['Selector to OFF','lift the catch, turn right past RIGHT']]],
   ['Between the tanks',[SCHOOL,'p.91'],[['Largest difference','10 US gal']]],
   ['Supply to the engine',[G1000,'p.2-1 to 2-7'],[FUEL_PRESSURE,['Fuel flow','1 to 20 US gal/h']]]],
  checks:[
   ['Walk-around',[SCHOOL,'p.70 to 75'],['Gauge shows 17 US gal: measure the tank, or plan with 17','Drain a little at both tanks and at the gascolator. Look for water and dirt','Tank vents and the pipes below the fuselage are open']],
   ['Refuelling',[SCHOOL,'p.99'],['First connect the aircraft to electrical ground','Ground points: the bare metal latches on the left and right step']],
   ['Electric fuel pump',[SCHOOL,'p.78 to 95'],[['Priming','ON, then OFF before START'],['Run-up, take-off','ON until 1,000 ft above the ground'],['From 5,000 ft density altitude','ON, against vapour bubbles'],['Tank change','ON, turn the selector, OFF'],['Landing','ON']]],
   ['Fuel selector',[SCHOOL,'p.76 to 94'],[['Before the start','fullest tank'],['Before taxiing','change it. At least 1 minute at 1,500 RPM on the other tank'],['Take-off, approach','fullest tank'],['Fire, landing without engine','OFF, p.22 to 31']]]],
  fails:[
   ['Low fuel pressure, pump is ON',[SCHOOL,'p.17'],['Check the fuel flow','High flow: suspect a leak. Nearest suitable airfield','Normal flow, engine smooth: probably the indication','Watch for rough running and loss of power']],
   ['Fuel flow in the red',[SCHOOL,'p.16'],['Look for the red message FUEL PRES LO','It shows: suspect a leak. Nearest airport','It does not show: probably the indication']],
   vapour,restart]},
 ignition:{
  limits:[['Magneto check',[SCHOOL,'p.86'],[['Engine speed','2,000 RPM'],['Largest drop','175 RPM'],['Largest difference','50 RPM'],['No drop at all','also a fault: grounding or timing']]],['The same check in the flight manual',[FLIGHT,'p.4A-22'],[['Key','L, BOTH, R, BOTH']]]],
  checks:[
   ['Run-up',[SCHOOL,'p.65, 86'],['Oil at least 100 °F, then 2,000 RPM','Lean to peak RPM','Key R, BOTH, L, BOTH','Read both drops and their difference','Later, at 1,000 RPM: mixture RICH below 5,000 ft density altitude']],
   shutdown],
  fails:[['Drop above 175 RPM',['Lycoming SI 1132B','the page on the magneto check'],['Lean slowly to peak RPM','Return to the check RPM and test again','Then mixture fully RICH']],rough]},
 oil:{
  limits:[
   ['Quantity',[SCHOOL,'p.74'],[['VFR flight','at least 4 qt'],['IFR flight','at least 6 qt']]],
   ['Engine oil',[FLIGHT,'p.2-5 to 2-6'],[['Most oil','8 qt'],['Grade','15W-50 or 20W-50'],OIL_PRESSURE,['Lowest pressure at idle','25 PSI'],OIL_HEAT]],
   cruise],
  checks:[
   ['After the start',[SCHOOL,'p.79'],['Oil pressure green within 15 s, or switch the engine off']],
   ['Warm-up',[SCHOOL,'p.85 to 87'],['Brakes set, 1,500 RPM for 1 minute','Oil temperature at least 100 °F before 2,000 RPM','Take-off with cold oil: pressure in the yellow is allowed']]],
  fails:[oilLow,oilHot,
   ['High oil pressure',[SCHOOL,'p.11, 50'],['After a cold start: less RPM, check again when the oil is warmer','Less RPM changes nothing: probably the indication. End the flight preparation','In flight with normal oil temperature: probably the indication']]]},
 cooling:{
  limits:[['Temperatures',[G1000,'p.2-1 to 2-7'],[HEAD,OIL_HEAT]],cruise],
  checks:[climb,['Descent',[SCHOOL,'p.93'],['Reduce power in steps, not at once','The cylinder head indication flashes: it cools too fast']]],
  fails:[headHot,oilHot]},
 drive:{
  limits:[starter,['Drive',[LYCOMING,'p.9'],[['Starter motor to crankshaft','16.556 : 1']]]],
  checks:[['Take-off power',[SCHOOL,'p.87'],['Throttle MAX, not abruptly','2,680 ± 20 RPM early in the take-off run','Rough, slow or too little RPM: abort']]],
  fails:[takeoffFailure,['Detonation or preignition',[HANDBOOK,'p.7-18 to 7-19'],['Less power','Climb less steeply for more cooling air','Richer mixture']]]},
 propeller:{
  limits:[
   ['MTV-12-B/183-59b',['Propeller supplement','p.2 to 5'],[RPM,['Take-off and continuous','2,700 RPM'],['Diameter','1.83 m'],['Blade angle at 75% radius','11° to 30°']]],
   ['Blades at the walk-around',[SCHOOL,'p.74 to 75'],[['Shake','3 mm at most'],['Angular play','2° at most'],['Before you touch it','ignition OFF, key out']]],
   ['Propeller check',[SCHOOL,'p.86'],[['Engine speed','2,000 RPM'],['Drop with the lever back','at most 500 RPM'],['Cycles','3']]],['The same check in the flight manual',[FLIGHT,'p.4A-22'],[['Drop with the lever back','250 to 500 RPM']]]],
  checks:[['RPM lever',[SCHOOL,'p.76 to 94'],[['Start, take-off','HIGH RPM'],['From 1,000 ft above the ground','2,400 RPM'],['Cruise','1,800 to 2,400 RPM'],['Before landing','HIGH RPM']]],
   ['Run-up',[SCHOOL,'p.86'],['2,000 RPM, RPM lever at HIGH RPM','Lever back until RPM has fallen by at most 500','Lever fully forward. Three times','Throttle IDLE: 600 to 800 RPM. Then 1,000 RPM']]],
  fails:[rpmHigh,rpmLow,restart,restartStopped]},
 electrical:{
  limits:[
   ['Supply',[FLIGHT,'p.7-39 to 7-42'],[['System','28 V DC'],['Alternator','70 A'],['Battery','24 V, 10 Ah or more'],['LOW VOLTS caution','below 24 V, clears above 25 V'],['Emergency battery','about 1 h 30 min for standby horizon and flood light']]],
   ['With ESS BUS ON',[SCHOOL,'p.28 to 29'],[['Still there','PFD, attitude, heading, air data, engine instruments, COM 1, GPS and NAV 1, transponder, pitot heat, flaps, landing light, flood light, starter'],['Without power','MFD, COM 2, GPS and NAV 2, electric fuel pump, instrument, strobe, position and taxi lights']]],
   ['Audio panel with ESS BUS ON',[OLDER,'p.20 to 22'],[['Power','none'],['COM 1','works in the pilot headset']]]],
  checks:[['Switches at the start',[SCHOOL,'p.76 to 83'],['Avionics master OFF, ESS BUS OFF','Battery ON','Engine runs: ALT ON, check the ammeter','Before taxiing: avionics master ON']]],
  fails:[noPower,groundPower,
   ['LOW VOLTS in flight',[SCHOOL,'p.51'],['Switch off what you do not need','Check the ammeter','It flashes and reads zero: alternator failure']],
   ['More than 32 V',[SCHOOL,'p.39'],['ESS BUS ON','ALT switch OFF. Leave the battery ON','Switch off what you do not need, above all the pitot heat','Nearest suitable airfield']],
   ['Everything electrical is lost',[SCHOOL,'p.36'],['Check all circuit breakers, pull them and set them again','HORIZON EMERGENCY ON, flood light as needed','Set the power by lever position and engine sound','Expect to land with the flaps as they are','Nearest suitable airfield']],
   breakers,smoke]},
 g1000:{
  limits:[engineBands,power,
   ['Alerts',[OLDER,'p.12 to 14'],[['OIL PRES LO','below 25 PSI'],['FUEL PRES LO','below 14 PSI'],['FUEL PRES HI','above 35 PSI'],['L or R FUEL LOW','below 3 US gal'],['LOW VOLTS','below 24 V'],['RPM flashes','above 2,780']]]],
  checks:[['At the end of the run-up',[SCHOOL,'p.86 to 87'],['Set both altimeters, G1000 and standby','Check the altitude and heading selection','Radios set, transponder code set, ADS-B on, flight ID set','Standby attitude indicator upright, no flag']]],
  fails:[...displays,message,hot]},
 architecture:{
  limits:[['Who gets power from where',['G1000 power diagram','the diagram'],[['Essential bus','PFD, GIA 1, AHRS, ADC, engine unit, transponder'],['Main bus','MFD'],['Avionics bus','GIA 2, audio panel']]]],
  checks:[],
  fails:[...displays,message,hot]},
 pitot:{
  limits:[['Probe heat',[FLIGHT,'p.7-47'],[['PITOT OFF','the heat is switched off'],['PITOT FAIL','the heat has failed'],['Standby airspeed and altimeter','need no electrical power']]]],
  checks:[
   ['Walk-around',[SCHOOL,'p.72'],['Cover off. Probe clean, its openings free','Stall warning: suck on the opening in the wing']],
   ['Before taxiing',[SCHOOL,'p.83, 87'],['Pitot heat ON: PITOT FAIL must not show','Pitot heat OFF: PITOT OFF shows','Before take-off: ON as needed']]],
  fails:[['Static source blocked',[FLIGHT,'p.4B-11'],['Alternate static OPEN, if installed','Pitot heat ON','Emergency windows closed']],icing,displays[2]]},
 aircraft:{
  limits:[byMass,otherSpeeds,speeds,standbySpeeds,
   ['Mass and balance',[FLIGHT,'p.2-12 to 2-13'],[['Take-off','2,646 lb'],['Landing','2,535 lb with the reinforced gear strut, otherwise 2,407 lb'],['Centre of gravity, aft','102.0 in'],['Forward, up to 2,161 lb','94.5 in'],['Forward, at 2,646 lb','97.6 in']]],
   ['Size',[TYPE,'the page on dimensions'],[['Span','11.94 m'],['Length','8.01 m'],['Tyres','nose 5.00-5, main 6.00-6 or 15×6.0-6']]]],
  checks:[
   ['Walk-around, the numbers',[SCHOOL,'p.70 to 75'],[['Tyres','main 36 PSI, nose 29 PSI'],['Oil','at least 4 qt VFR, 6 qt IFR'],['Propeller blades','shake 3 mm, angular play 2° at most'],['Fuel drains','both tanks and the gascolator'],['Stall warning','suck on the opening'],['Gauge shows 17 US gal','measure the tank']]],
   landing,
   ['Flight in rain',[SCHOOL,'p.99'],[['Take-off distance','longer'],['Top speed','lower'],['Very heavy rain','avoid it: you see too little']]]],
  fails:[emergencyLanding,fieldLanding,
   ['The aircraft lies on its back',[SCHOOL,'p.42'],['Leave through the rear door','Release the front hinge of this door. A placard beside it shows how']],
   ['DOOR OPEN in flight',[SCHOOL,'p.41'],['Slow down at once, below 140 KIAS','Look at the canopy and the rear door','Never try to lock the rear door in flight','Next suitable airfield']],
   ['Emergency transmitter',['ELT supplement','p.9-S4-11'],[['In flight','ARM'],['Before a forced landing','ON'],['Monthly test','first 5 minutes of the hour, 3 sweeps at most']]]]},
 controls:{
  limits:[
   ['Travel',[MAINT,'06-00-00 p.6 to 7'],[['Ailerons','20° up, 13° down'],['Elevator','18° up, 17° down'],['Rudder','24° left, 26° right'],['Flaps','UP 0°, T/O 20°, LDG 42°']]],
   ['Flap speeds',[SCHOOL,'p.94'],[['T/O','108 KIAS'],['LDG','91 KIAS']]]],
  checks:[
   ['Before taxiing',[SCHOOL,'p.83'],['Flaps UP, T/O, LDG, T/O. Compare the light with the flaps']],
   ['Before take-off',[SCHOOL,'p.85 to 86'],['Flaps and trim at T/O','Controls free, and each one moves the right way']]],
  fails:[['Flaps do not move, or the light is wrong',[SCHOOL,'p.54'],['Look at the flaps themselves','Stay in the white arc','Try all three switch positions','Only UP or T/O works: 60 to 76 KIAS for your mass, flat approach with power','LDG works: land normally']]]},
 landing:{
  limits:[
   ['Static geometry at normal load',[MAINT,'06-00-00 p.4'],[['Track','2.97 m'],['Wheelbase','1.68 m'],['Example tires','6.00-6 main, 5.00-5 nose. Verify installed configuration.']]],
   ['Free-castering fork',[MAINT,'32-20-00 p.1'],[['Stops','30° left and right of center']]],
   ['Tire pressure in AMM Rev. 7',[MAINT,'12-10-00 p.11'],[['Main','2.5 bar (36 psi)'],['Nose','2.0 bar (29 psi)']]]],
  checks:[
   ['Tire inspection',[MAINT,'12-10-00 p.11'],['Look at the tread and sidewalls','Compare the slip marks on the tire and rim']],
   ['Trace the load paths',[MAINT,'32-10-00 p.1 and 32-20-00 p.1'],['Main axle to steel spring and the two mounts','Nose fork to swinging tube, elastomer pack and engine mount']]],
  fails:[
   ['Landing above the maximum landing weight',[SCHOOL,'p.56'],[['Approach at 2,646 lb','73 KIAS'],['Approach at 2,535 lb','71 KIAS'],['Touchdown','softly. A hard landing can damage the gear']]],
   ['Shimmy',[MAINT,'32-20-00 p.101'],['Low swivel friction is one possible cause. The fork can oscillate while rolling.']],
   ['Loss of one brake',[MAINT,'32-40-00 p.6'],['Between the master cylinders, the copilot can lose braking on that side while the pilot retains it.','Downstream of the pilot master, a leak can affect both seats on that side.']]]},
 brakes:{
  limits:[
   ['Brakes',[MAINT,'32-40-00 p.3 to 4'],[['Fluid','MIL-H-5606A, red'],['Circuits','2, one for each main wheel'],['Reservoirs','on the copilot master cylinders']]],
   ['Tyre pressure',[SCHOOL,'p.72 to 75'],[['Main wheels','36 PSI (2.5 bar)'],['Nose wheel','29 PSI (2.0 bar)']]]],
  checks:[
   ['Taxiing',[SCHOOL,'p.72, 84'],['Walk-around: no leak at the brake line, slip marks in line','Parking brake released','Test the brakes when the aircraft starts to roll']],
   ['Set the parking brake',[FLIGHT,'p.7-10'],['Lever down until it catches','Pump the toe pedals until they are firm','Pressure falls with time: chock the wheels']],
   ['Release it',[FLIGHT,'p.7-10'],['Press the toe pedals','Push the lever up']]],
  fails:[
   ['Brakes do not work',[SCHOOL,'p.33'],['Land on grass if you can: it slows the aircraft','A collision is likely and you have time: fuel selector OFF, mixture LEAN, ignition OFF, master switch OFF']],
   ['A main tyre is flat',[SCHOOL,'p.32'],['Tell the tower','Land on the runway side of the good tyre','Touch down with that wing low','Hold the direction with the rudder and strong braking']]]},
 cabin:{
  limits:[],
  checks:[['Before the start',[SCHOOL,'p.76, 79, 85'],['Rear door closed and latched','Canopy latched in position 1 or 2, the cooling gap','Battery ON: the CO detector flashes twice','Before take-off: canopy closed and latched, no DOOR OPEN message']]],
  fails:[['Suspected carbon monoxide',[SCHOOL,'p.40'],['Cabin heat OFF','Ventilation open','Emergency windows open','Front canopy unlatched. It stays partly open, the aircraft flies almost as before'],4],smoke,takeoffFireStop,takeoffFireFly,icing]},
 aero:{
  limits:[byMass,power,otherSpeeds,glideRatio,
   ['Stall, flaps UP, 2,535 lb',[FLIGHT,'p.5-9'],[['0° of bank','52 KIAS'],['30°','57 KIAS'],['45°','66 KIAS'],['60°','79 KIAS']]],
   ['Load and manoeuvres',[TYPE,'p.5 to 6'],[['Flaps UP','+3.8 g to −1.52 g'],['Flaps T/O or LDG','+2.0 g'],['Manoeuvring speed','94 KIAS up to 2,284 lb, 111 KIAS above'],['Spins','prohibited'],['Crosswind shown in tests','20 kt']]]],
  checks:[climb,landing],
  fails:[['Unintended spin',[SCHOOL,'p.34'],['Throttle IDLE','Rudder fully against the rotation','Stick fully forward','Ailerons neutral. Do steps 1 to 4 together, at once','Flaps UP','Rotation stops: rudder neutral','Pull carefully. Do not exceed the red line of the airspeed'],7],glide,emergencyLanding,takeoffFailure]},
 nav:{
  limits:[['Installed in this aircraft',[G1000,'the equipment list'],[['GPS','two receivers with WAAS'],['VOR and ILS','NAV 1 and NAV 2'],['ADF','yes'],['DME','no. Use the GPS distance'],['Autopilot','no'],['Synthetic vision','no']]]],
  checks:[],
  fails:[displays[1],displays[2]]}
}

// ------------------------------------------------------------------ one flight, step by step
// The page #flight. Each step opens a lab view, with the step beside it.
//
//   phase  {id, name, pages, level, steps}. level is the height in the picture of the flight, from 0 to 1.
//   step   [what you do, what happens inside, 'lab id/view', what to try there, page]
//
// To check a lab id or view, open the lab in the browser. The address ends in both, as in #lab/fuel/supply.
// This is a selection in our own words, in the order of the school's procedures. It does not replace the checklist.
window.trip={doc:SCHOOL,phases:[
 {id:'walk',name:'Walk-around',pages:'p.70 to 75',level:0,steps:[
  ['Ignition key out','A magneto makes its spark without a battery. The OFF position grounds both magnetos. If a grounding wire is broken, a turn of the propeller by hand can fire a cylinder.','ignition/mag','Drag the ringed magnet round. The cam opens the breaker points once per turn.','p.70 and 75'],
  ['Read the fuel gauge, then measure','The level probe ends at 17 gallons, but the tank holds 20.6. A reading of 17 can mean anything above it. Measure, or plan with 17.','fuel/supply','Select the label Level probe. Then step a tank from Has fuel to Empty.','p.70 to 71'],
  ['Check all exterior lights','One unit on each wingtip holds three lights: red or green in front, the strobe in the middle, white at the rear. There is none on the tail. The landing and taxi lights share a window in the left wing.','aircraft/exterior','Show the labels with the tag symbol. Select Wingtip lights, then Landing light.','p.70 to 74'],
  ['Tyres, brake lines, slip marks','Main wheels 36 PSI, nose wheel 29 PSI. A wet brake line means that the caliper loses fluid. The slip marks show whether the tyre has turned on its rim.','brakes/disc','Drag the ringed piston. The linings close on the disc.','p.72 to 75'],
  ['Drain both tanks and the gascolator','Water and dirt are heavier than fuel and collect at the lowest points. The sample shows them before the engine gets them.','fuel/supply','Open the three drains: one below each tank and one below the gascolator.','p.72 to 75'],
  ['Test the stall warning by suction','Close to the stall, the pressure at a small hole in the left wing leading edge drops. Suction on that hole does the same, and the horn sounds.','aero/flow','Choose Attached, then Near stall. Compare the air around the leading edge.','p.72'],
  ['Pitot cover off, openings clear','One probe below the left wing feeds the G1000 and the standby instruments. An insect in the front opening is enough to lose the airspeed.','pitot/probe','Drag the red cap onto the pitot opening and watch the airspeed.','p.72'],
  ['Look at every antenna','The white whip on top belongs to COM 1, the bent one below to COM 2. Blades under the belly serve the transponder and DME, two domes on the roof the GPS. The NAV antenna is hidden in the tail.','aircraft/exterior','Show the labels and select GPS and COM 1. Turn the aircraft over to find COM 2.','p.73 and 75'],
  ['Check the control surfaces and hinges','Rods connect the ailerons and the elevator to the stick. Cables connect the rudder to the pedals. Nothing may block them, and every safety pin must be in place.','controls/path','Drag an aileron. The rods and both sticks follow.','p.73 to 74'],
  ['Read the oil dipstick','At least 4 quarts for VFR and 6 for IFR. The pump draws its oil from the sump. If the level is too low, it draws air and the pressure falls.','oil/system','Select Trace oil and follow one round from the sump and back.','p.74'],
  ['Shake each propeller blade','The blade turns in a bearing inside the hub. More than 3 mm of shake or 2° of play points to a worn or loose part in there.','propeller/root','Inspect the bearing balls and ferrule. They hold the blade in the hub.','p.74']]},
 {id:'before',name:'Before the start',pages:'p.76',level:0,steps:[
  ['RPM lever HIGH RPM','Without oil pressure, a spring holds the blades at fine pitch. The lever at HIGH RPM asks for the same, so the propeller is easy to turn.','propeller/hub','Choose Stop shaft. Observe the spring bias toward fine pitch as the shaft stops.','p.76'],
  ['Alternate air CLOSED','Closed, the engine breathes through the paper filter. Open, it takes warm, unfiltered air from the engine bay.','induction/valve','Drag the ringed lever and watch the openings line up.','p.76'],
  ['Alternate static valve CLOSED','Open, the instruments take the static pressure from the cabin. It is usually a little lower there, so altitude and airspeed read too high.','pitot/instruments','Open the ringed valve and compare altitude and airspeed with before.','p.76'],
  ['Avionics master and ESS BUS OFF, battery ON','The starter takes a very large current, and the voltage dips. The avionics bus stays off until the engine runs.','electrical/system','Choose Battery only. Then switch the avionics master and see what gets power.','p.76'],
  ['Fuel selector on the fullest tank','There is no BOTH. The engine draws from one wing at a time, and you choose which.','fuel/supply','Turn the selector from Left to Right, then to Off. A safety catch guards OFF.','p.76']]},
 {id:'start',name:'Start',pages:'p.78 to 79',level:0,steps:[
  ['Electric pump ON, listen','The electric pump builds pressure while the engine stands still. Its sound is the test that it works.','fuel/supply','Switch the pump on and off. With the pump on, the bypass stays closed.','p.78'],
  ['Mixture RICH for 3 to 5 seconds, then LEAN','The throttle is 3 cm open. Fuel sprays from the four nozzles into the intake ports and waits there. This is the prime. Then bring the throttle back to 1 cm.','starting/prime','Follow the amber lines from the divider to the four cylinders.','p.78'],
  ['Pump OFF, propeller area clear, key to START','The key itself does not carry the starter current. It closes a relay, and the relay sends battery power to the starter.','starting/relay','Drag the key to START and watch the relay close.','p.78 to 79'],
  ['Turn the starter for 10 seconds at most','The solenoid slides the pinion into the ring gear, then the motor turns. Meanwhile the SlickSTART box makes the spark strong. The motor gets hot quickly. Let it cool for 20 seconds, and for half an hour after six tries.','starting/engage','Drag the gold pinion into the ring gear and back.','p.78'],
  ['It fires: mixture RICH at once, then 1,000 RPM','The engine starts on the fuel of the prime. That is gone after a few turns, so the servo must deliver before then.','starting/catch','Press Play and count the first power strokes.','p.79'],
  ['Oil pressure green within 15 seconds','The pump gears turn with the engine and push oil to the bearings. No pressure after 15 seconds: switch the engine off.','oil/pump','Drag the drive gear round. The pockets between the teeth carry the oil.','p.79'],
  ['Alternator ON, check the ammeter','Until now the battery fed everything. The alternator takes over and charges the battery again.','electrical/system','Change from Battery only to Normal and see where the current comes from.','p.79']]},
 {id:'taxi',name:'Taxi',pages:'p.83 to 85',level:0,steps:[
  ['Avionics master ON','The avionics relay closes. GIA 2 starts, with COM 2, NAV 2 and GPS 2, and the audio panel gets power.','electrical/loads','Switch the avionics master. The third column lights up.','p.83'],
  ['Run on the other tank for one minute','The fuel in the lines keeps the engine alive for a while, even from an empty tank. One minute at 1,500 RPM proves that the new tank delivers.','fuel/supply','Select Left and step the left tank to Empty. After a moment the lines run dry.','p.83'],
  ['Flaps UP, T/O, LDG, T/O','One electric motor moves both flaps, and a tube joins them. The light only shows what the switches report, so look at the flaps too.','controls/surface','Choose UP, T/O and LDG and compare the light with the flap.','p.83'],
  ['Pitot heat ON, test, OFF','ON: the caution PITOT FAIL must not show. It means that the heater does not work. OFF: the caution PITOT OFF shows.','pitot/system','Switch the pitot heat on. Then pull its breaker and read the PFD.','p.83'],
  ['Release the parking brake','The lever works a valve that kept the pressure at both wheels. When it opens, the fluid can return.','brakes/park','Choose Lock, then Pump both. Then choose Release and watch the pressure go.','p.84'],
  ['Test the brakes as you start to roll','Each toe pedal pushes its own piston and works on its own wheel. The first metres show whether both sides hold.','brakes/system','Drag one toe pedal and follow the pressure to its wheel.','p.84'],
  ['In the turns, check heading and slip ball','One brake is enough to start a turn, because the nose wheel turns freely. In a left turn on the ground, the heading decreases and the ball moves to the right.','brakes/taxi','Hold only the left brake. Which way does the aircraft turn?','p.84'],
  ['Idle wanders on a hot day: 1,800 to 2,000 RPM','Hot fuel lines make vapour bubbles, and the fuel flow becomes uneven. One to two minutes at higher RPM move cooler fuel through them.','fuel/lines','Follow the four thin lines from the divider to the hot cylinders.','p.84 to 85']]},
 {id:'runup',name:'Run-up',pages:'p.85 to 87',level:0,steps:[
  ['Canopy and rear door closed and latched','DOOR OPEN shows on the PFD while one of them is not locked. It must be gone before you take off.','aircraft/exterior','Open the front canopy and the rear door with their ringed markers. Then close them.','p.85'],
  ['Electric pump ON, mixture RICH, fullest tank','The electric pump stands ready in case the engine-driven pump fails during the take-off.','fuel/aircraft','Change from Left to Right and see which wing feeds the engine.','p.85 to 86'],
  ['Controls free and correct, trim T/O','Stick to the left: the left aileron goes up and the right one goes down. This is the last chance to find a control that moves the wrong way.','controls/aircraft','Name the surfaces that must move. Then drag the dot of the control stick and look.','p.86'],
  ['Oil at least 100 °F, then 2,000 RPM','Cold oil is thick and takes the shortcut past the cooler. As the oil warms up, the valve closes the shortcut.','oil/valve','Change from Cold to Hot. The thermal element grows and closes the bypass.','p.86'],
  ['Magnetos: R, BOTH, L, BOTH','On one magneto, each cylinder burns from one plug only. That is slower, so the RPM falls: 175 at most, and 50 between the sides. No drop suggests that a magneto is not grounded.','ignition/switch','Turn the key to R and to L. Then choose the example No drop · L.','p.86'],
  ['RPM lever back and forward, three times','The RPM may fall by 500 at most. Each cycle moves warm oil through the hub and shows that the governor answers.','propeller/system','Choose Run-up. Pull the RPM lever back and return it to HIGH for each cycle.','p.86'],
  ['Throttle IDLE: 600 to 800 RPM','At idle, the air is too slow for a good measurement in the venturi. A valve linked to the throttle sets the idle fuel.','fuel/servo','Drag the throttle plate closed and watch the idle valve move with it.','p.86'],
  ['Set both altimeters','The G1000 and the standby altimeter use the same static pressure, but each has its own pressure setting.','g1000/dials','Choose Practice: new pressure and set both.','p.86']]},
 {id:'takeoff',name:'Take-off and climb',pages:'p.87 to 89',level:.52,path:'pattern',steps:[
  ['Full throttle, not abruptly: 2,680 ± 20 RPM','More power wants to turn the propeller faster. The governor makes the blades coarser and holds the RPM. If the engine does not reach it, abort the take-off.','propeller/system','Set the RPM lever to 2,700, then move Engine power up.','p.87'],
  ['Keep straight with the pedals','At full power and low speed, four effects pull the nose to the left. The right pedal holds against them.','aero/prop','Choose P-factor, Torque, Slipstream and Gyro one by one, then All.','p.88'],
  ['Nose wheel up at 59 knots, then 67','Near the ground the wing has less drag. The aircraft can lift off before it can climb well, so let it gain speed. 67 knots is for 2,646 lb. Below 2,205 lb it is 60.','aero/ground','Go from Near surface to Clear and watch the induced drag grow.','p.88'],
  ['Above 400 feet: flaps UP, 76 knots','The flaps helped at low speed. Now they only cost power. A higher speed also sends more cooling air through the engine.','aero/power','Select Split drag, then compare Slow with Best glide.','p.88'],
  ['1,000 feet: 2,400 RPM, pump OFF','The governor lets oil into the hub and the blades turn coarser. The RPM falls while the throttle stays at full power.','propeller/trend','Choose Select lower RPM in the scenario list. Compare RPM and blade angle.','p.88'],
  ['From 5,000 feet density altitude: pump ON, lean','Low outside pressure makes vapour in the fuel lines, so the pump helps. Thin air needs less fuel: keep the EGT constant with the mixture.','fuel/servo','Drag the mixture plate and watch the fuel that passes.','p.89']]},
 {id:'cruise',name:'Cruise',pages:'p.90 to 92',level:1,steps:[
  ['Set power and 1,800 to 2,400 RPM','You choose the RPM once. When the speed changes, the governor turns the blades and the RPM stays.','propeller/air','Raise True airspeed. The blade angle grows until the RPM is back at 2,400.','p.90'],
  ['Pitch, power, then trim','Every flight condition has its own pitch, RPM and manifold pressure. Set them and wait. The airspeed follows last. Then trim until the stick needs no force.','g1000/presets','Choose En-route, then Slow flight. Then choose Practice: set it yourself.',[TRAINING,'p.170 to 171']],
  ['Watch cylinder heads and oil','Good for a long engine life: 150 to 400 °F at the heads and 165 to 220 °F in the oil. Air from the front inlets carries the heat away.','cooling/whole','Set Power demand high and Airspeed low. Then open Monitor and watch the CHT.','p.90 to 91'],
  ['Lean the mixture','Best economy, up to 75 % power: lean until the engine runs rough, then enrich until it is smooth. The EGT is now at its peak. Best power: enrich until it is 100 °F lower.','g1000/multi','Scroll down to the Engine tab and choose Run sweep. The EGT rises to its peak and falls.','p.92'],
  ['Change tanks with the pump ON','The pump keeps the pressure up while the selector passes from one tank to the other. Keep the difference within 10 gallons, with long-range tanks within 8.','fuel/aircraft','Switch the electric pump on, then change from Left to Right.','p.91']]},
 {id:'approach',name:'Descent and approach',pages:'p.93 to 95',level:.52,path:'pattern',steps:[
  ['Reduce power in small steps','The cylinder heads may cool by 50 °F per minute at most. A hot engine, a closed throttle and a fast descent together can cool them too quickly.','cooling/inlets','Set Airspeed high and pull Power demand down. Open Monitor and watch the CHT.','p.93'],
  ['Set the avionics and brief the approach','With the wrong source selected, the needle shows a different course. Check whether the HSI follows GPS or the localizer.','nav/ils','Keep the localizer needle in the centre with small heading changes.','p.94'],
  ['Flaps T/O below 108 knots, LDG below 91','The air load on a flap grows with the square of the speed. The limits protect the flaps and their drive.','controls/surface','Choose Flaps UP, T/O and LDG and watch the hinge line.','p.94'],
  ['Pump ON, mixture RICH, HIGH RPM','The aircraft is now ready for a go-around. With the lever at HIGH RPM, full throttle gives full power at once.','propeller/system','Move the RPM lever to 2,700. The blades turn to a finer pitch.','p.94'],
  ['Approach speed for your mass','A lighter aircraft stalls at a lower speed, so it can approach more slowly: 73 knots at 2,646 lb, 67 at 2,407 lb, 58 at 1,874 lb.','aero/power','Move Weight / reference and watch the curves shift.','p.95'],
  ['Strong or gusty wind: fly faster','A gust can take away several knots at once. The school’s procedures ask for a higher approach speed in strong wind, wind shear or turbulence.','aero/slip','Choose Drift. Then find the bank that keeps the track on the centreline.','p.95']]},
 {id:'landing',name:'Landing and shutdown',pages:'p.96 to 98',level:0,steps:[
  ['Throttle IDLE, brakes as required','Just after touchdown the wings still carry a part of the weight, so the tyres grip less. Press the pedals smoothly.','brakes/master','Drag the toe pedal. The piston pushes the fluid toward the wheel.','p.96'],
  ['Clear of the runway: pump OFF, pitot heat OFF, flaps UP','The school switches the electric pump off where it can, so that it lasts longer. Without airflow the heated probe gets very hot.','electrical/loads','Find the fuel pump and the pitot heat. Which bus feeds each of them?','p.96'],
  ['Avionics master OFF','The avionics bus loses its power before the engine stops and the voltage falls.','electrical/system','Choose Normal and switch the avionics master on and off.','p.97'],
  ['Ignition OFF for a moment, then BOTH','The RPM must drop at once. If the engine runs on, a grounding wire is broken and the propeller stays dangerous.','ignition/switch','Turn the key to OFF. Both leads must connect to ground.','p.97'],
  ['Mixture LEAN stops the engine','The servo shuts off the fuel and a spring closes the divider. No fuel stays in the cylinders for an accidental start.','fuel/lines','Pull Mixture back to Idle cutoff and watch the divider close.','p.97'],
  ['Key out, listen on 121.5','A hard landing can switch on the emergency locator transmitter. A radio on 121.5 MHz tells you.','aircraft/cutaway','Show the labels with the tag symbol, then select ELT behind the cabin.','p.97'],
  ['Walk round once more','Look at the propeller, the tyres, the wing tips and the tail skid. Damage that you report now does not surprise the next crew.','aircraft/exterior','Turn the aircraft and find these four places.','p.98']]}
]}
