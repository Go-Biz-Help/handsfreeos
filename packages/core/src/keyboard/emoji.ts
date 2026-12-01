/**
 * The emoji on the HandsFreeOS keyboard (docs/phone-keyboard.md, "Emoji"): a few hundred of the ones people send,
 * each with the words its search finds it by. The keyboard is native code that only draws, so the app sends this list
 * with the templates and links, and a new emoji or a better search word reaches every keyboard with no store build.
 *
 * Kept to emoji every iPhone the app runs on can draw (iOS 16.4, Emoji 15.0 and earlier); an Android phone leaves out
 * any its own font can't draw. No skin tones: the phone's own emoji keyboard, a tap of the globe away, has those.
 *
 * One line each: the emoji, a space, then its search words in lower case.
 */

export interface KeyboardEmojiGroup {
  readonly id: string;
  /** What a screen reader calls the group's button. */
  readonly name: string;
  /** The emoji on the group's button. */
  readonly icon: string;
  /** One emoji a line: the emoji, a space, its search words. A keyboard splits it when the emoji open. */
  readonly list: string;
}

const group = (id: string, name: string, icon: string, lines: string): KeyboardEmojiGroup => ({
  id,
  name,
  icon,
  list: lines
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n'),
});

export const KEYBOARD_EMOJI: readonly KeyboardEmojiGroup[] = [
  group(
    'smileys',
    'Smileys and hearts',
    '😀',
    `
    😀 grinning face smile happy
    😃 grinning big eyes smile happy
    😄 grinning smiling eyes happy laugh
    😁 beaming grin smile happy
    😆 laughing squinting haha lol
    😅 sweat smile relief phew nervous
    🤣 rolling floor laughing rofl lol haha
    😂 tears joy laughing lol haha crying
    🙂 slight smile
    🙃 upside down silly sarcasm
    😉 wink
    😊 smiling blush happy warm
    😇 angel halo innocent
    🥰 smiling hearts love adore
    😍 heart eyes love
    🤩 star struck wow excited amazing
    😘 blowing kiss love
    😗 kissing
    😚 kissing closed eyes
    😙 kissing smiling
    🥲 smiling tear grateful touched
    😋 yum delicious tasty
    😛 tongue out
    😜 winking tongue joking silly
    🤪 zany crazy silly goofy
    😝 squinting tongue
    🤑 money mouth rich cash dollar
    🤗 hug hugging thanks
    🤭 hand over mouth oops giggle
    🫢 open eyes hand over mouth shocked gasp
    🫣 peeking eye nervous
    🤫 shh shushing quiet secret
    🤔 thinking hmm wonder
    🫡 salute yes respect
    🤐 zipper mouth secret quiet
    🤨 raised eyebrow skeptical doubt
    😐 neutral meh
    😑 expressionless blank
    😶 no mouth speechless silent
    🫥 dotted line invisible
    😏 smirk
    😒 unamused annoyed
    🙄 rolling eyes whatever
    😬 grimacing awkward yikes
    😮‍💨 exhaling sigh relief
    🤥 lying
    😌 relieved calm peaceful
    😔 pensive sad sorry
    😪 sleepy tired
    🤤 drooling
    😴 sleeping zzz tired
    😷 mask sick
    🤒 thermometer sick fever ill
    🤕 bandage hurt injured
    🤢 nauseated sick gross
    🤮 vomiting sick
    🤧 sneezing sick cold tissue
    🥵 hot heat sweating
    🥶 cold freezing
    🥴 woozy dizzy
    😵 dizzy knocked out
    😵‍💫 spiral eyes dizzy confused
    🤯 mind blown exploding head shocked
    🤠 cowboy hat
    🥳 party celebrate birthday congrats
    🥸 disguise glasses
    😎 cool sunglasses
    🤓 nerd glasses smart
    🧐 monocle curious inspect
    😕 confused
    🫤 diagonal mouth unsure meh
    😟 worried
    🙁 slight frown sad
    ☹️ frowning sad
    😮 open mouth surprised wow
    😯 hushed surprised
    😲 astonished shocked wow
    😳 flushed embarrassed blush
    🥺 pleading puppy eyes please
    🥹 holding back tears grateful touched
    😦 frowning open mouth
    😧 anguished
    😨 fearful scared
    😰 anxious sweat nervous
    😥 sad relieved
    😢 crying tear sad
    😭 loudly crying sobbing sad
    😱 screaming fear shocked omg
    😖 confounded
    😣 persevering struggling
    😞 disappointed sad
    😓 downcast sweat tired
    😩 weary tired exhausted
    😫 tired exhausted
    🥱 yawning tired bored
    😤 steam nose frustrated huff
    😡 pouting angry mad red
    😠 angry mad
    🤬 cursing swearing angry
    🫨 shaking face shocked
    😈 smiling devil horns
    👿 angry devil
    💀 skull dead
    💩 poop
    🤡 clown
    👻 ghost halloween boo
    👽 alien
    🤖 robot bot ai
    😺 smiling cat
    🙈 see no evil monkey
    🙉 hear no evil monkey
    🙊 speak no evil monkey
    ❤️ red heart love
    🧡 orange heart love
    💛 yellow heart love
    💚 green heart love
    💙 blue heart love
    💜 purple heart love
    🖤 black heart
    🤍 white heart
    🤎 brown heart
    🩷 pink heart love
    🩵 light blue heart
    💔 broken heart
    ❤️‍🔥 heart on fire
    ❤️‍🩹 mending heart healing
    ❣️ heart exclamation
    💕 two hearts love
    💞 revolving hearts love
    💓 beating heart love
    💗 growing heart love
    💖 sparkling heart love
    💘 heart arrow cupid love
    💝 heart ribbon gift love
    💋 kiss lips
    💯 hundred points perfect score 100
    💢 anger
    💥 boom collision explosion bang
    💫 dizzy star sparkle
    💦 sweat droplets water splash
    💨 dash wind fast gone
    💬 speech bubble message chat text
    💭 thought bubble thinking
    💤 zzz sleep tired
    `,
  ),
  group(
    'people',
    'People and hands',
    '👋',
    `
    👋 waving hand hello hi bye
    🤚 raised back hand
    🖐️ hand fingers splayed five
    ✋ raised hand stop high five
    🖖 vulcan salute
    🫱 rightwards hand
    🫲 leftwards hand
    🫳 palm down hand
    🫴 palm up hand
    👌 ok okay perfect
    🤌 pinched fingers
    🤏 pinching small little
    ✌️ victory peace two
    🤞 fingers crossed luck hope
    🫰 snap money fingers
    🤟 love you gesture
    🤘 rock on horns
    🤙 call me shaka hang loose
    👈 pointing left
    👉 pointing right
    👆 pointing up
    👇 pointing down
    ☝️ index pointing up one
    🫵 pointing at you
    👍 thumbs up yes good like approve ok
    👎 thumbs down no bad dislike
    ✊ raised fist
    👊 fist bump punch
    🤛 left fist bump
    🤜 right fist bump
    👏 clapping applause bravo congrats
    🙌 raising hands hooray celebrate praise
    🫶 heart hands love
    👐 open hands
    🤲 palms up together
    🤝 handshake deal agreement partner
    🙏 folded hands please thank you thanks pray
    ✍️ writing hand sign
    💅 nail polish
    🤳 selfie
    💪 flexed biceps strong muscle
    🧠 brain smart
    👀 eyes look see watching
    👁️ eye
    👂 ear listen
    👃 nose
    👄 mouth lips
    🦷 tooth dentist
    👶 baby
    🧒 child kid
    👦 boy
    👧 girl
    🧑 person adult
    👨 man
    👩 woman
    🧓 older person
    👴 old man grandpa
    👵 old woman grandma
    🙋 person raising hand question me
    🙋‍♂️ man raising hand
    🙋‍♀️ woman raising hand
    🤷 shrug dunno
    🤷‍♂️ man shrugging shrug
    🤷‍♀️ woman shrugging shrug
    🤦 facepalm
    🤦‍♂️ man facepalm
    🤦‍♀️ woman facepalm
    🙅 no gesture
    🙆 ok gesture
    💁 tipping hand information help
    🙇 bowing sorry thank you
    🧑‍💻 technologist computer work laptop
    👨‍💻 man technologist computer
    👩‍💻 woman technologist computer
    🧑‍🔧 mechanic repair technician
    👨‍🔧 man mechanic plumber technician
    👩‍🔧 woman mechanic technician
    🧑‍🏭 factory worker welder
    👷 construction worker builder
    👷‍♂️ man construction worker builder
    👷‍♀️ woman construction worker builder
    🧑‍🍳 cook chef
    🧑‍⚕️ health worker doctor nurse
    🧑‍🏫 teacher
    🧑‍💼 office worker business
    🧑‍🌾 farmer
    🧑‍🎨 artist painter
    🧑‍🚒 firefighter
    👮 police officer
    🕵️ detective
    🧑‍✈️ pilot
    🧑‍⚖️ judge
    🧑‍🎓 student graduate
    🤵 person tuxedo groom
    👰 person veil bride wedding
    🤰 pregnant
    🧑‍🤝‍🧑 people holding hands
    👫 couple
    👪 family
    🚶 walking
    🏃 running
    💃 dancing woman
    🕺 dancing man
    🧍 standing
    🧘 yoga meditation lotus
    🛀 bath
    🛌 sleeping bed
    👣 footprints
    🗣️ speaking head talking
    👤 bust silhouette person user
    👥 busts people team users group
    🫂 people hugging hug
    `,
  ),
  group(
    'nature',
    'Animals and nature',
    '🐶',
    `
    🐶 dog face puppy
    🐕 dog
    🐩 poodle dog
    🐱 cat face kitty
    🐈 cat
    🐭 mouse
    🐹 hamster
    🐰 rabbit bunny
    🦊 fox
    🐻 bear
    🐼 panda
    🐨 koala
    🐯 tiger
    🦁 lion
    🐮 cow
    🐷 pig
    🐸 frog
    🐵 monkey
    🐔 chicken
    🐧 penguin
    🐦 bird
    🐤 chick
    🦆 duck
    🦅 eagle
    🦉 owl
    🐴 horse
    🦄 unicorn
    🐝 bee honeybee
    🦋 butterfly
    🐛 bug caterpillar
    🐞 ladybug
    🐜 ant
    🕷️ spider
    🐢 turtle
    🐍 snake
    🐙 octopus
    🦀 crab
    🐠 tropical fish
    🐟 fish
    🐬 dolphin
    🐳 whale
    🦈 shark
    🐘 elephant
    🦒 giraffe
    🐑 sheep
    🐐 goat
    🦌 deer
    🐿️ squirrel chipmunk
    🦔 hedgehog
    🐾 paw prints pet
    🦃 turkey thanksgiving
    🐓 rooster
    🕊️ dove peace
    🌵 cactus
    🌲 evergreen tree pine
    🌳 tree
    🌴 palm tree
    🌱 seedling sprout grow plant
    🌿 herb leaf
    ☘️ shamrock
    🍀 four leaf clover luck lucky
    🍃 leaves wind
    🍂 fallen leaves autumn fall
    🍁 maple leaf fall autumn
    🌾 rice sheaf grain
    🌷 tulip flower
    🌹 rose flower
    🥀 wilted flower
    🌺 hibiscus flower
    🌸 cherry blossom flower spring
    🌼 blossom flower
    🌻 sunflower
    💐 bouquet flowers
    🍄 mushroom
    🌍 earth globe world europe africa
    🌎 earth globe world americas
    🌏 earth globe world asia
    🌕 full moon
    🌙 crescent moon night
    ⭐ star
    🌟 glowing star
    ✨ sparkles shiny new clean magic
    ⚡ lightning bolt zap electric power fast
    🔥 fire hot flame lit
    💧 droplet water
    🌊 wave ocean water
    ☀️ sun sunny
    🌤️ sun small cloud
    ⛅ sun behind cloud partly cloudy
    ☁️ cloud cloudy
    🌧️ rain cloud
    ⛈️ thunderstorm storm
    🌩️ lightning cloud
    ❄️ snowflake cold winter snow
    ☃️ snowman snow
    🌈 rainbow
    ☔ umbrella rain
    🌪️ tornado
    🌫️ fog
    `,
  ),
  group(
    'food',
    'Food and drink',
    '🍔',
    `
    🍏 green apple
    🍎 red apple
    🍐 pear
    🍊 orange tangerine
    🍋 lemon
    🍌 banana
    🍉 watermelon
    🍇 grapes
    🍓 strawberry
    🫐 blueberries
    🍒 cherries
    🍑 peach
    🥭 mango
    🍍 pineapple
    🥥 coconut
    🥝 kiwi
    🍅 tomato
    🥑 avocado
    🥦 broccoli
    🥬 leafy green lettuce
    🥒 cucumber
    🌶️ hot pepper spicy chili
    🌽 corn
    🥕 carrot
    🧄 garlic
    🧅 onion
    🥔 potato
    🍞 bread
    🥐 croissant
    🥖 baguette bread
    🥨 pretzel
    🧀 cheese
    🥚 egg
    🍳 cooking fried egg breakfast
    🥞 pancakes breakfast
    🧇 waffle breakfast
    🥓 bacon
    🥩 steak meat
    🍗 chicken leg poultry
    🍖 meat bone
    🌭 hot dog
    🍔 hamburger burger
    🍟 fries
    🍕 pizza
    🥪 sandwich
    🌮 taco
    🌯 burrito
    🥗 salad
    🍝 spaghetti pasta
    🍜 noodles ramen
    🍲 stew pot food
    🍛 curry rice
    🍣 sushi
    🍱 bento box
    🥟 dumpling
    🍤 shrimp
    🍚 rice
    🍿 popcorn
    🍩 doughnut donut
    🍪 cookie
    🎂 birthday cake
    🍰 cake slice shortcake
    🧁 cupcake
    🥧 pie
    🍫 chocolate
    🍬 candy
    🍭 lollipop
    🍦 soft ice cream
    🍨 ice cream
    🍯 honey
    🥛 milk
    ☕ coffee hot drink tea
    🍵 tea
    🧃 juice box
    🥤 cup straw soda drink
    🧋 bubble tea boba
    🍺 beer
    🍻 beers cheers
    🥂 clinking glasses cheers champagne toast
    🍷 wine
    🥃 whiskey tumbler
    🍸 cocktail martini
    🍹 tropical drink
    🍾 champagne bottle celebrate
    🧊 ice
    🥄 spoon
    🍴 fork knife
    🍽️ plate dinner restaurant
    🥡 takeout box
    🧂 salt
    `,
  ),
  group(
    'activities',
    'Celebrations and activities',
    '🎉',
    `
    🎉 party popper celebrate congrats tada
    🎊 confetti ball celebrate
    🎈 balloon birthday party
    🎁 gift present wrapped
    🎀 ribbon bow
    🎃 jack o lantern pumpkin halloween
    🎄 christmas tree holiday
    🎆 fireworks
    🎇 sparkler
    🧨 firecracker
    🎗️ reminder ribbon awareness
    🎟️ admission tickets
    🎫 ticket
    🏆 trophy winner award champion
    🏅 sports medal
    🥇 first place gold medal
    🥈 second place silver medal
    🥉 third place bronze medal
    ⚽ soccer football
    🏀 basketball
    🏈 american football
    ⚾ baseball
    🥎 softball
    🎾 tennis
    🏐 volleyball
    🏉 rugby
    🎱 pool eight ball billiards
    🏓 ping pong table tennis
    🏸 badminton
    🏒 ice hockey
    ⛳ golf flag
    🏌️ golfer golfing
    🎣 fishing
    🥊 boxing glove
    🥋 martial arts
    🎽 running shirt
    🛹 skateboard
    ⛸️ ice skate
    🎿 skis skiing
    🏂 snowboarder
    🏋️ weight lifting gym workout
    🤸 cartwheel gymnastics
    🏊 swimming
    🚴 biking cycling bicycle
    🧗 climbing
    🎯 bullseye target dart goal
    🎮 video game controller
    🎲 dice game
    🧩 puzzle piece
    🎨 artist palette paint art
    🎬 clapper board movie film
    🎤 microphone sing karaoke
    🎧 headphones music
    🎼 musical score
    🎹 piano music
    🥁 drum
    🎷 saxophone
    🎺 trumpet
    🎸 guitar
    🎻 violin
    🎭 performing arts theater
    🎪 circus tent
    🎵 musical note music
    🎶 musical notes music song
    `,
  ),
  group(
    'travel',
    'Travel and places',
    '🚗',
    `
    🚗 car automobile drive
    🚕 taxi
    🚙 suv car
    🚌 bus
    🏎️ racing car
    🚓 police car
    🚑 ambulance
    🚒 fire engine truck
    🚐 minibus van
    🛻 pickup truck
    🚚 delivery truck moving
    🚛 semi truck lorry
    🚜 tractor
    🏍️ motorcycle
    🛵 scooter
    🚲 bicycle bike
    🛴 kick scooter
    🚨 police light siren emergency alert
    ⛽ fuel gas pump
    🚧 construction barrier roadwork
    🚦 traffic light
    🛑 stop sign
    ⚓ anchor
    ⛵ sailboat
    🚤 speedboat
    🛳️ cruise ship
    🚢 ship
    ✈️ airplane flight travel plane
    🛫 departure takeoff plane
    🛬 arrival landing plane
    🚁 helicopter
    🚀 rocket launch fast
    🛸 ufo
    🚂 train locomotive
    🚆 train
    🚇 metro subway
    🗺️ world map
    🧭 compass
    📍 round pushpin location pin place address
    📌 pushpin pin
    🏠 house home
    🏡 house garden home yard
    🏘️ houses neighborhood
    🏢 office building
    🏬 department store
    🏪 convenience store shop
    🏫 school
    🏥 hospital
    🏦 bank
    🏨 hotel
    🏭 factory
    🏗️ building construction crane
    🏛️ classical building government
    ⛪ church
    🕌 mosque
    🕍 synagogue
    🏰 castle
    🗽 statue of liberty
    🗼 tower
    🌉 bridge night
    🌃 night stars city
    🌆 cityscape dusk
    🌇 sunset city
    🌅 sunrise
    🌄 sunrise mountains
    🏔️ snow mountain
    ⛰️ mountain
    🏕️ camping tent
    ⛺ tent
    🏖️ beach umbrella vacation
    🏝️ desert island
    🏞️ national park
    🛣️ motorway highway road
    🛤️ railway track
    🎡 ferris wheel
    🎢 roller coaster
    🧳 luggage suitcase travel
    🌋 volcano
    `,
  ),
  group(
    'objects',
    'Work and objects',
    '💡',
    `
    📱 mobile phone cell smartphone
    📲 phone arrow call me
    ☎️ telephone phone call
    📞 phone receiver call
    📠 fax
    💻 laptop computer
    🖥️ desktop computer monitor
    🖨️ printer
    ⌨️ keyboard
    🖱️ computer mouse
    💾 floppy disk save
    📷 camera photo
    📸 camera flash photo picture
    📹 video camera
    🎥 movie camera film
    📺 tv television
    📻 radio
    ⏰ alarm clock time reminder
    ⏱️ stopwatch timer
    ⏲️ timer clock
    🕰️ mantelpiece clock
    ⌛ hourglass done time
    ⏳ hourglass waiting time
    📡 satellite antenna
    🔋 battery
    🔌 electric plug power
    💡 light bulb idea
    🔦 flashlight
    🕯️ candle
    🧯 fire extinguisher
    💸 money wings spend payment
    💵 dollar bill cash money
    💶 euro money
    💷 pound money
    🪙 coin money
    💰 money bag cash rich
    💳 credit card payment pay
    🧾 receipt invoice bill
    💎 gem diamond
    ⚖️ balance scale justice law legal
    🪜 ladder
    🧰 toolbox tools repair
    🔧 wrench tool fix repair plumber
    🔨 hammer tool build
    ⚒️ hammer pick
    🛠️ hammer wrench tools repair fix
    ⛏️ pick
    🪚 saw carpentry
    🪛 screwdriver
    🔩 nut bolt
    ⚙️ gear settings
    🧱 brick
    🪠 plunger plumbing
    🔗 link chain url
    ⛓️ chains
    🧲 magnet
    🪣 bucket
    🧹 broom sweep cleaning clean
    🧺 basket laundry
    🧻 roll paper toilet
    🧼 soap wash clean
    🧽 sponge clean
    🧴 lotion bottle
    🚿 shower
    🛁 bathtub
    🚽 toilet
    🚰 water tap faucet
    🪑 chair
    🛋️ couch sofa
    🛏️ bed
    🚪 door
    🪟 window
    🔑 key
    🗝️ old key
    🔒 locked lock secure
    🔓 unlocked
    🔐 locked key secure
    🛡️ shield protect security
    🔔 bell notification
    🔕 bell slash mute
    📣 megaphone announcement
    📢 loudspeaker announcement
    🎙️ studio microphone podcast
    📦 package box delivery shipping parcel
    📫 mailbox
    📬 mailbox mail
    📮 postbox
    ✉️ envelope mail email letter
    📧 email
    📨 incoming envelope
    📩 envelope arrow send
    📥 inbox tray
    📤 outbox tray
    📝 memo note write
    ✏️ pencil edit
    🖊️ pen
    🖋️ fountain pen sign
    🖌️ paintbrush paint
    🖍️ crayon
    📄 page document file
    📃 page curl document
    📑 bookmark tabs
    📊 bar chart stats report
    📈 chart increasing growth up trend
    📉 chart decreasing down
    📅 calendar date schedule
    📆 tear off calendar date
    🗓️ spiral calendar schedule appointment
    📇 card index contacts
    🗂️ card index dividers files
    📁 file folder
    📂 open file folder
    🗃️ card file box
    🗄️ file cabinet
    🗑️ wastebasket trash delete
    📋 clipboard checklist
    📎 paperclip attach attachment
    🖇️ linked paperclips
    📏 straight ruler measure
    📐 triangular ruler measure
    ✂️ scissors cut
    📓 notebook
    📚 books study
    📖 open book read
    🔖 bookmark
    🏷️ label tag price
    📰 newspaper news
    🔍 magnifying glass search find
    🔎 magnifying glass search
    🔬 microscope
    🔭 telescope
    🩺 stethoscope doctor
    💊 pill medicine
    💉 syringe shot vaccine
    🩹 bandage
    🧪 test tube
    🌡️ thermometer temperature
    🧬 dna
    👓 glasses
    🕶️ sunglasses
    👔 necktie shirt
    👕 shirt tshirt
    👖 jeans
    🧥 coat
    👗 dress
    👟 sneaker shoe
    👞 shoe
    👠 high heel
    👢 boot
    🧢 cap hat
    🎩 top hat
    🎓 graduation cap
    👑 crown king queen
    💍 ring wedding engagement
    👜 handbag purse
    🎒 backpack
    🛒 shopping cart
    🛍️ shopping bags
    🧸 teddy bear
    🪴 potted plant
    `,
  ),
  group(
    'symbols',
    'Symbols',
    '✅',
    `
    ✅ check mark done yes complete
    ☑️ check box
    ✔️ check mark
    ❌ cross mark no wrong x
    ❎ cross mark button
    ➕ plus add
    ➖ minus
    ➗ divide
    ✖️ multiply x
    ❗ exclamation mark important
    ❕ white exclamation
    ❓ question mark
    ❔ white question
    ‼️ double exclamation
    ⁉️ exclamation question
    ⚠️ warning caution
    🚫 prohibited no not allowed
    ⛔ no entry
    🚭 no smoking
    📵 no phones
    ♻️ recycling recycle
    ⭕ hollow red circle
    🔴 red circle
    🟠 orange circle
    🟡 yellow circle
    🟢 green circle
    🔵 blue circle
    🟣 purple circle
    ⚫ black circle
    ⚪ white circle
    🟥 red square
    🟧 orange square
    🟨 yellow square
    🟩 green square
    🟦 blue square
    🟪 purple square
    ⬛ black square
    ⬜ white square
    🔶 orange diamond
    🔷 blue diamond
    🔺 red triangle up
    🔻 red triangle down
    ➡️ right arrow
    ⬅️ left arrow
    ⬆️ up arrow
    ⬇️ down arrow
    ↗️ up right arrow
    ↘️ down right arrow
    ↙️ down left arrow
    ↖️ up left arrow
    ↔️ left right arrow
    ↕️ up down arrow
    ↩️ return arrow reply back
    ↪️ forward arrow
    🔄 arrows refresh sync repeat
    🔃 arrows reload
    🔁 repeat loop
    🔀 shuffle
    ▶️ play
    ⏸️ pause
    ⏹️ stop
    ⏺️ record
    ⏭️ next track
    ⏮️ previous track
    ⏩ fast forward
    ⏪ rewind
    🔼 up button
    🔽 down button
    🆕 new
    🆓 free
    🆗 ok
    🆒 cool
    🆙 up
    🆘 sos help emergency
    ℹ️ information info
    🅿️ parking
    🚻 restroom
    ♿ wheelchair accessible
    💲 dollar sign money
    💱 currency exchange
    ™️ trademark tm
    ©️ copyright
    ®️ registered
    #️⃣ hash pound number
    *️⃣ asterisk star
    0️⃣ zero 0
    1️⃣ one 1
    2️⃣ two 2
    3️⃣ three 3
    4️⃣ four 4
    5️⃣ five 5
    6️⃣ six 6
    7️⃣ seven 7
    8️⃣ eight 8
    9️⃣ nine 9
    🔟 ten 10
    🔢 numbers 1234
    🔤 letters abc
    🔚 end arrow
    🔙 back arrow
    🔛 on arrow
    🔝 top arrow
    🔜 soon arrow
    🕐 one clock time
    🕑 two clock time
    🕒 three clock time
    🕓 four clock time
    🕔 five clock time
    🕕 six clock time
    🕖 seven clock time
    🕗 eight clock time
    🕘 nine clock time
    🕙 ten clock time
    🕚 eleven clock time
    🕛 twelve clock noon midnight time
    ♥️ heart suit
    ♠️ spade suit
    ♦️ diamond suit
    ♣️ club suit
    ☮️ peace symbol
    ✝️ cross christian
    ☪️ star crescent
    ✡️ star of david
    ☯️ yin yang
    🔅 dim brightness
    🔆 bright brightness
    📶 signal bars antenna
    🛜 wireless wifi
    📳 vibration mode
    📴 phone off
    🔇 muted speaker
    🔈 speaker low volume
    🔉 speaker medium volume
    🔊 speaker loud volume
    💠 diamond dot
    🔘 radio button
    🏧 atm
    `,
  ),
  group(
    'flags',
    'Flags',
    '🏁',
    `
    🏁 chequered flag finish race
    🚩 red flag warning
    🎌 crossed flags
    🏴 black flag
    🏳️ white flag
    🏳️‍🌈 rainbow flag pride
    🏴‍☠️ pirate flag
    🇺🇸 united states usa america flag
    🇨🇦 canada flag
    🇲🇽 mexico flag
    🇬🇧 united kingdom uk britain flag
    🇮🇪 ireland flag
    🇦🇺 australia flag
    🇳🇿 new zealand flag
    🇫🇷 france flag
    🇩🇪 germany flag
    🇪🇸 spain flag
    🇮🇹 italy flag
    🇵🇹 portugal flag
    🇧🇷 brazil flag
    🇦🇷 argentina flag
    🇨🇴 colombia flag
    🇵🇷 puerto rico flag
    🇨🇺 cuba flag
    🇩🇴 dominican republic flag
    🇵🇭 philippines flag
    🇮🇳 india flag
    🇨🇳 china flag
    🇯🇵 japan flag
    🇰🇷 south korea flag
    🇻🇳 vietnam flag
    🇳🇬 nigeria flag
    🇿🇦 south africa flag
    🇺🇦 ukraine flag
    🇵🇱 poland flag
    🇳🇱 netherlands flag
    🇸🇪 sweden flag
    🇮🇱 israel flag
    🇸🇦 saudi arabia flag
    🇦🇪 united arab emirates uae flag
    🇹🇷 turkey flag
    🇪🇺 european union eu flag
    `,
  ),
];

/** How many a keyboard remembers of the emoji a person used last. They stay on the phone. */
export const KEYBOARD_EMOJI_RECENT = 32;
