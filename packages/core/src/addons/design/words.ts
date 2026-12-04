/**
 * Design Studio in words (docs/designstudio.md): what its pages, its editor and its refusals say, the same wherever
 * they're said (the web now, the phone and the Assistant from the same lines). Browser-safe and pure.
 *
 * Sentence case, buttons are verbs, curly apostrophes, and nothing says what isn't built.
 */
import { fmtMonthDay, localDayOf } from '../../calendar/when';
import { AI_PICTURE_PRICE, CUTOUT_PRICE } from './aipictures';
import { DESIGN_LIMITS } from './doc';
import type { PageAlign } from './layout';
import { DESIGN_PAGES } from './pages';
import { DOWNLOAD_DPI, OWN_SIZE_LIMITS, type DesignGroup, type DesignUnit } from './sizes';
import { SHAPE_STARTER_NAMES, type ShapeStarter } from './things';

export { DESIGN_PAGES };

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export const DESIGN_GROUP_WORDS: Readonly<Record<DesignGroup, string>> = {
  post: 'To post',
  print: 'To print',
};

export const PAGE_ALIGN_WORDS: Readonly<Record<PageAlign, string>> = {
  left: 'Left edge',
  center: 'Center, side to side',
  right: 'Right edge',
  top: 'Top edge',
  middle: 'Middle, top to bottom',
  bottom: 'Bottom edge',
};

export const DESIGN_WORDS = {
  title: 'Design Studio',

  /** The Designs page. */
  designs: {
    title: DESIGN_PAGES.designs,
    sub: (business: string) => `Flyers, posts, cards and signs for ${business}`,
    newDesign: 'New design',
    templates: DESIGN_PAGES.templates,
    search: 'Search designs',
    filterLabel: 'Which designs to show',
    all: 'All',
    count: (n: number) => count(n, 'design', 'designs'),
    emptyTitle: 'No designs yet',
    empty:
      'Pick a size and start on a blank page. Your logo, color and font are waiting in the editor.',
    noMatchTitle: 'No designs match',
    noMatch: 'Try another word, or show all designs.',
    showAll: 'Show all designs',
    showMore: 'Show more',
    changed: (when: string) => `Changed ${when}`,
    /** On a design with more than one page. */
    pages: (n: number) => count(n, 'page', 'pages'),
    noPicture: 'No picture yet',
    menuLabel: (name: string) => `More for ${name}`,
    open: 'Open',
    rename: 'Rename',
    copy: 'Make a copy',
    saveTemplate: 'Save as a template',
    remove: 'Remove',
  },

  /**
   * The Templates page: the ready-made ones, already in the business's logo, color and font, and under Your
   * templates the business's own, each a design saved to start from again.
   */
  templates: {
    title: DESIGN_PAGES.templates,
    sub: 'Pick one, change the words, and it’s yours.',
    /** The strip that says whose logo, color and font the ready-made ones are wearing. */
    kit: 'Shown in your brand kit',
    kitEmpty:
      'Shown in HandsFreeOS’s color and font until you add yours. Add your logo, color and font, and every one of these changes to match.',
    kitFont: (font: string) => `Font: ${font}`,
    kitColor: (hex: string) => `Color: ${hex.toUpperCase()}`,
    changeKit: 'Change your brand kit',
    filterLabel: 'Which templates to show',
    all: 'All',
    /** One chip for each kind of ready-made template, then the business's own. */
    kinds: {
      flyer: 'Flyers',
      newsletter: 'Newsletters',
      social: 'Social posts',
      card: 'Business cards',
      postcard: 'Postcards',
      sign: 'Signs',
    },
    yours: 'Your templates',
    yoursSub: 'Designs you saved to start from again: a monthly newsletter, a flyer, a post.',
    /** A small mark on the ones made for the business's line of work. */
    forYou: 'For your line of work',
    drawing: 'Drawing it…',
    drawFailed: 'This one’s picture didn’t draw. It still opens: choose Use this template.',
    loading: 'Getting the templates…',
    loadFailed: 'The templates didn’t load. Check your connection and reload the page.',
    starting: 'Starting your design…',
    search: 'Search templates',
    count: (n: number) => count(n, 'template', 'templates'),
    emptyTitle: 'No templates of your own yet',
    empty:
      'Make a design you’ll want again, like this month’s newsletter. Then open its ⋯ menu on Designs and choose Save as a template.',
    noMatchTitle: 'No templates match',
    noMatch: 'Try another word.',
    use: 'Use this template',
    change: 'Change the template',
    badge: 'Template',
    /** Said in the editor while a template is open. */
    changing: 'You’re changing a template. Designs already started from it stay as they are.',
    saved: (name: string) => `${name} is in Templates now. Your design is still in Designs.`,
    used: (name: string) => `${name} is in Designs, ready to change.`,
    goToDesigns: 'Go to Designs',
    /** Put on the design open in the editor by the Assistant, in place of a new design. */
    whatOn: 'Put the template on the design that’s open',
    whatStarterOn: (template: string | null) =>
      template
        ? `Put the ${template} template on the design that’s open`
        : 'Put a ready-made template on the design that’s open',
    cardTitleOn: (name: string) => `Put it on ${name}?`,
    /** The change it is, in the business's history. */
    putOn: (template: string) => `laid out again from the ${template} template`,
  },

  /** The New design box. */
  newDesign: {
    title: 'New design',
    sub: 'Pick a size. Each one is ready for where it’s going.',
    own: 'Your own size',
    width: 'Width',
    height: 'Height',
    unit: 'Measured in',
    units: { in: 'Inches', px: 'Pixels' },
    name: 'Name',
    nameHint: 'So you can find it again. You can change it later.',
    start: 'Start designing',
    cancel: 'Cancel',
    fromTemplate: 'Start from a template',
    toPost: DESIGN_GROUP_WORDS.post,
    toPrint: DESIGN_GROUP_WORDS.print,
    ownHint: (unit: DesignUnit) =>
      `From ${OWN_SIZE_LIMITS[unit].min} to ${OWN_SIZE_LIMITS[unit].max.toLocaleString('en-US')} ${unit === 'in' ? 'inches' : 'pixels'} each way.`,
    /** What a new design is called until someone names it: "Flyer", "Square post", "Design". */
    untitled: (sizeName: string | null) => sizeName ?? 'Design',
    created: (name: string) => `${name} is ready. Open it to add words, pictures and shapes.`,
  },

  /** A design made from words (./compose.ts), by the Assistant. */
  make: {
    cardTitle: (name: string) => `Make ${name}?`,
    /** Made on the design open in the editor, in place of a new one. */
    cardTitleOn: (name: string) => `Make it on ${name}?`,
    whatOn: 'Make it on the design that’s open',
    /** Where it's kept, so nobody takes it for a post on a calendar. */
    where: 'Where',
    whereValue: 'In Design Studio, under Designs',
    whereOn: (name: string) => `On ${name}, the design you have open`,
    replaces:
      'This takes the place of what’s on it now. What’s there is kept in Earlier versions, so it can be brought back.',
    /** The change it is, in the business's history. */
    madeOn: (pages: number) =>
      pages > 1 ? `laid out again from words, with ${pages} pages` : 'laid out again from words',
    size: 'Size',
    look: 'Look',
    looks: {
      band: 'A band of your brand color, with the headline on it',
      clean: 'A white page, with your brand color as an accent',
      bold: 'The whole page in your brand color',
    },
    says: (page: number, of: number) => (of > 1 ? `Page ${page} says` : 'It says'),
    more: (n: number) => `and ${n} more ${n === 1 ? 'page' : 'pages'}`,
    with: 'With',
    withLogo: 'your logo',
    withName: 'your business’s name',
    withDetails: 'your phone and website',
    withPicture: (n: number) => (n === 1 ? 'your picture' : `${n} of your pictures`),
    /** What one is called until someone names it: its headline, kept short. */
    untitled: (headline: string) => {
      const flat = headline.trim().replace(/\s+/g, ' ');
      return flat.length > 60 ? `${flat.slice(0, 59).trimEnd()}…` : flat;
    },
    small: 'There’s a lot to fit, so the words come out small. Saying less makes them bigger.',
    leftOut:
      'Not everything fits on a page this size, so some of it is left off: the points first, then the line under the headline, then the picture.',
    done: (name: string, pages: number) =>
      pages > 1
        ? `${name} is ready, with ${pages} pages. Open it to change anything.`
        : `${name} is ready. Open it to change anything.`,
    doneOn: (name: string, replaced: boolean) =>
      replaced
        ? `${name} is made. What was on it is in Earlier versions.`
        : `${name} is made. Change anything right on the page.`,
  },
  /** A design changed a step at a time (./steps.ts), by the Assistant. */
  change: {
    cardTitle: (name: string) => `Change ${name}?`,
    step: (n: number) => `${n}`,
    more: (n: number) => `and ${n} more ${n === 1 ? 'change' : 'changes'}`,
    undo: 'What it is now is kept in Earlier versions, so it can be brought back.',
    done: (name: string, steps: number) =>
      `${name} is changed${steps > 1 ? `: ${steps} things` : ''}. What it was is in Earlier versions.`,
  },

  rename: {
    title: 'Rename design',
    label: 'Name',
    save: 'Save',
    done: (name: string) => `It’s called ${name} now.`,
  },
  copy: {
    name: (name: string) => `Copy of ${name}`.slice(0, DESIGN_LIMITS.name),
    done: (name: string, template: boolean) =>
      `${name} is in ${template ? 'Templates' : 'Designs'}.`,
  },
  /** Make it another size (./resize.ts): a copy of a design, laid out again for a page of another size. */
  resize: {
    action: 'Change size',
    title: 'Change size',
    sub: 'Pick the new size, then what gets it.',
    how: 'Everything keeps its place and is made bigger or smaller to fit. Backgrounds stretch to the new edges.',
    /** What gets the new size. */
    what: 'What changes',
    all: (pages: number) => (pages > 1 ? `Every page (all ${pages})` : 'This design'),
    allHint: 'The design itself changes. Undo takes it back.',
    one: (page: number) => `Only page ${page}`,
    oneHint: 'The other pages stay the size they are. Undo takes it back.',
    copy: 'A copy',
    copyHint: 'You get a copy in the new size. This one stays as it is.',
    room: 'That’s a very different shape, so the copy will have room left over. Move things into it, or make them bigger.',
    roomHere:
      'That’s a very different shape, so there will be room left over. Move things into it, or make them bigger.',
    unsaved: 'Your last changes couldn’t be saved, so no copy was made. Try again in a moment.',
    confirm: 'Make the copy',
    confirmHere: 'Change size',
    working: 'Making the copy…',
    cancel: 'Cancel',
    /** Said once a size changed in the editor: "Page 2 is now Story · 1080 × 1920." */
    changed: (size: string, page: number | null) =>
      `${page === null ? 'This design' : `Page ${page}`} is now ${size}. Undo takes it back.`,
    /** A page's size in the panel, and the button under it. */
    sizeLabel: 'Size',
    sizes: (n: number) => `This design has pages of ${n} sizes.`,
    /** The Assistant's card for a change to the design itself. */
    cardTitleHere: (name: string) => `Change the size of ${name}?`,
    toHere: 'It will be',
    whatAll: 'Every page',
    whatOne: (page: number) => `Only page ${page}`,
    before: 'The design as it is now',
    beforeValue: 'Kept in Earlier versions',
    doneHere: (name: string, size: string) => `${name} is now ${size}.`,
    /** What the design's history says of it. */
    said: (size: string, page: number | null, of: number) =>
      page === null
        ? `Made ${of > 1 ? 'every page' : 'the page'} ${size}`
        : `Made page ${page} ${size}`,
    /** What a design with pages of more than one size is, on the card. */
    mixed: 'Pages of different sizes',
    /** "Spring flyer (Square post)", "Spring flyer (5 × 7 in)". */
    name: (name: string, size: string) => {
      const tail = ` (${size})`;
      return `${name.slice(0, Math.max(1, DESIGN_LIMITS.name - tail.length))}${tail}`;
    },
    cardTitle: (name: string) => `Make ${name} another size?`,
    from: 'It is',
    to: 'The copy will be',
    keeps: 'The design you have',
    keepsValue: 'Stays as it is',
    done: (name: string, template: boolean) =>
      `${name} is in ${template ? 'Templates' : 'Designs'}. Open it to move anything that needs it.`,
  },
  remove: {
    title: (name: string) => `Remove ${name}?`,
    body: 'It leaves Designs. It isn’t deleted: an owner or admin can bring it back by finding it in Search everything, under Archived, and pressing Restore.',
    confirm: 'Remove',
    done: (name: string) => `${name} was removed.`,
  },

  /** The editor. */
  editor: {
    back: 'Designs',
    nameLabel: 'Design name',
    saving: 'Saving…',
    saved: 'Saved',
    unsaved: 'Not saved yet',
    saveFailed: 'Couldn’t save',
    tryAgain: 'Try saving again',
    undo: 'Undo',
    redo: 'Redo',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    zoomFit: 'Fit the page',
    download: 'Download',
    more: 'More for this design',
    leaveUnsaved: 'Your last changes aren’t saved yet.',
    reload: 'Reload the page',
    closePanel: 'Close this panel',
    /** Said in place of the editor on a screen too small to design on. */
    tooNarrow:
      'The editor needs a bigger screen. Open this design on a computer, or turn a tablet sideways.',
    opening: 'Opening the editor…',
    /** Said when another thing won't fit. */
    full: (most: number) => `A page holds up to ${most} things. Remove some to add more.`,
    renameFailed: 'The name couldn’t be saved. Check your connection and type it again.',

    /** AI words, at the top of the panel for a box of words (docs/designstudio.md, "AI words"). */
    aiWords: {
      title: 'AI words',
      ask: 'What should it say?',
      askHint: 'Like “a headline for our spring special”',
      write: 'Write',
      hows: {
        shorter: 'Shorter',
        longer: 'Longer',
        friendlier: 'Friendlier',
        punchier: 'Punchier',
        fix: 'Fix spelling',
      },
      going: 'Writing…',
      pick: 'Press one to put it in the box.',
      used: 'In the box now. Undo brings the old words back.',
      nothingToFix: 'Nothing to fix: the spelling and grammar are right.',
      close: 'Close these',
      /** Read out for one of the ways: "Way 2 of 3". */
      option: (n: number, of: number) => `Way ${n} of ${of}`,
      failed: 'The AI couldn’t be reached. Check your connection and try again.',
    },

    /** The Assistant, beside the editor (docs/designstudio.md, "The Assistant changes a design"). */
    assistant: {
      open: 'Ask HandsFreeOS',
      changed: 'The Assistant changed this design. Undo takes it back.',
      renamed: (name: string) => `The Assistant renamed this design to ${name}.`,
      gone: 'This design was removed. An owner or admin can bring it back from Search everything, under Archived.',
    },

    /** The rail on the left, and each panel it opens. */
    rail: {
      words: 'Words',
      pictures: 'Pictures',
      videos: 'Videos',
      music: 'Music',
      shapes: 'Shapes',
      icons: 'Icons',
      graphics: 'Graphics',
      frames: 'Frames',
      charts: 'Charts',
      tables: 'Tables',
      qr: 'QR code',
      kit: 'Brand kit',
      layers: 'Layers',
    },
    /**
     * Motion (docs/designstudio.md, "Motion"): how things move when a design plays, and the player. The ways
     * themselves are named in ./motion.ts.
     */
    motion: {
      play: 'Play',
      playTitle: 'Play from this page',
      playNothing:
        'Nothing moves yet. Pick something on the page, then choose how it comes in under Motion.',
      player: 'Your design, playing',
      getting: 'Getting it ready…',
      failed:
        'This design couldn’t be played: one of its pictures didn’t load. Check your connection and press Play again.',
      pause: 'Pause',
      resume: 'Play',
      again: 'Play again',
      stop: 'Stop',
      upTo: 'How far through',
      time: (at: string, of: string) => `${at} of ${of}`,
      hint: 'Pick something on the page to choose how it moves. With nothing picked, this is the whole page.',
      several: (n: number) => `${n} things`,
      comesIn: 'Comes in',
      whileShown: 'While it shows',
      goesOut: 'Goes out',
      none: 'None',
      forWords: 'For words',
      startsAfter: 'Starts after',
      takes: 'Takes',
      /** Puts a time someone typed back to the way's own. */
      ownTime: 'Back to its own time',
      /** Puts when a thing goes out back to the usual: gone just as its page ends. */
      atTheEnd: 'Back to leaving as the page ends',
      seconds: 'seconds',
      pace: 'Speed',
      ramp: 'Ramp',
      rampHint: 'How its speed changes as it comes in and goes out.',
      rampOwn: 'Its own',
      rampOwnSays: 'the way each one was made to move',
      page: 'This page',
      pageShows: 'Shows for',
      pageAll: 'Everything comes in',
      pageAllHint: 'One after another, from the top of the page down.',
      pageEmpty: 'There’s nothing on this page yet.',
      turn: 'Then, to the next page',
      turnLast: 'This is the last page, so there’s no next page to go to.',
      whole: (time: string) => `The whole design plays for ${time}.`,
      playPage: 'Play this page',
      stills: 'A picture or a PDF shows everything in its place.',
      /** Read out for a tile: "Rise: comes up from a little below". */
      tile: (name: string, says: string) => `${name}: ${says}`,
    },
    /**
     * A design's sound: one under the whole design. It's added under Music on the left, and how it plays is under
     * Motion on the right, with nothing picked on the page.
     */
    sound: {
      title: 'Sound',
      hint: 'One sound plays under the whole design: in Play, and in a video of it.',
      add: 'Add a sound',
      /** Under Motion, where the sound's settings are: each opens Music on the left. */
      open: 'Add music or a sound',
      swap: 'Change the sound',
      /** Under Music, on a design with a sound: opens its settings under Motion. */
      plays: 'Change how it plays',
      playsHint:
        'How loud it is, when it starts, which part plays, its fades and its beat. They open under Motion, on the right.',
      adding: 'Adding your sound…',
      added: (name: string) => `${name} plays under your design now. Press Play to hear it.`,
      /** The same, for a sound whose beat was found as it was added: "120". */
      addedWithBeat: (name: string, bpm: string) =>
        `${name} plays under your design now, and its beat (${bpm} a minute) is marked on the timeline. Press Play to hear it.`,
      another: 'Use another',
      remove: 'Remove',
      removed: 'The sound is off your design.',
      kinds: 'An MP3, M4A or AAC file, up to 25 MB and 10 minutes.',
      rights: 'Use a sound that’s yours to use: one you made, bought, or were told you may use.',
      /** For someone who may use Design Studio but not add files to the business's records. */
      notYours:
        'Adding a sound takes being able to change this business’s records. Ask an owner or admin to let you, or to add the sound.',
      /** "Jingle.mp3 · 32 s". */
      file: (name: string, time: string) => `${name} · ${time}`,
      volume: 'How loud',
      volumeSays: (percent: number) => `${percent}%`,
      /** When in the design it starts. */
      at: 'Starts at',
      atHint: 'Counted from the start of the design.',
      part: 'Which part plays',
      partHint: 'Counted from the start of the sound itself.',
      from: 'From',
      to: 'To',
      ownEnd: 'Back to its own end',
      fades: 'Fades',
      fadeIn: 'Fades in over',
      fadeOut: 'Fades out over',
      again: 'Start again when it runs out',
      /** The sound's beat (docs/designstudio.md, "The music's beat"). */
      beat: 'Beat',
      beatHint: 'Mark a song’s beat on the timeline, and what you drag there lines up with it.',
      beatFind: 'Find the beat',
      beatFinding: 'Listening…',
      beatAgain: 'Find it again',
      beatMine: 'Set it myself',
      bpm: 'Beats a minute',
      beatFirst: 'First beat at',
      beatFirstHint:
        'Counted from the start of the sound itself. Move it a little if the marks on the timeline are just off the music.',
      beatHalf: 'Half as many',
      beatDouble: 'Twice as many',
      beatOff: 'Take the beat off',
      /** "Found 120 beats a minute…". */
      beatFound: (bpm: string) => `Found ${bpm} beats a minute. They’re marked on the timeline.`,
      beatNone: (name: string) =>
        `No steady beat was found in ${name}. If it has one, press Set it myself and type its beats a minute.`,
      beatCantListen: (name: string) =>
        `${name} couldn’t be listened to. Check your connection and try again.`,
      /** The sound is shorter than the design and isn't set to start again. */
      runsOut: (at: string) => `It runs out ${at} in. After that the design plays in silence.`,
      /** It starts after the design has ended. */
      neverHeard: (time: string) =>
        `The design plays for ${time}, so a sound that starts after that is never heard. Pick an earlier start.`,
      /** The design is shorter than the sound. */
      cutShort: (time: string) => `The design plays for ${time}, so the sound stops there.`,
      gone: 'This design’s sound isn’t there anymore: its file was deleted. Add it again, or remove it.',
      wrongKind: (name: string) =>
        `${name} isn’t a kind of sound a design takes. Pick an MP3, M4A or AAC file.`,
      tooBig: (name: string) =>
        `${name} is over 25 MB. Pick a shorter sound, or save it as an MP3 first, which is smaller.`,
      tooLong: (name: string, time: string, most: string) =>
        `${name} is ${time} long, and a design’s sound can be up to ${most}. Cut it shorter first, or pick another.`,
      cantRead: (name: string) =>
        `${name} couldn’t be read as a sound. It may be damaged, or not really a sound file. Try another one.`,
      failed: (name: string) => `${name} couldn’t be added. Check your connection and try again.`,
      cantPlay:
        'The sound didn’t load, so this is playing without it. Check your connection and press Play again.',
      mute: 'Turn the sound off',
      unmute: 'Turn the sound on',
    },
    /**
     * A video clip on a page (docs/designstudio.md, "Video clips"): added under Videos on the left, and with one
     * picked, which part of it plays is under Motion on the right.
     */
    clip: {
      add: 'Add a video clip',
      adding: 'Adding your clip…',
      hint: 'A clip is a picture that moves. It plays in Play and in a video of your design.',
      /** With a frame picked: the clip goes in it. */
      hintFrame: 'A frame is picked: the clip you add goes in it, cut to its shape.',
      kinds: 'An MP4, MOV or WebM file, up to 25 MB and 3 minutes.',
      rights: 'Use a clip that’s yours to use: one you filmed, bought, or were told you may use.',
      /** For someone who may use Design Studio but not add files to the business's records. */
      notYours:
        'Adding a clip takes being able to change this business’s records. Ask an owner or admin to let you, or to add the clip.',
      added: (name: string) => `${name} is on your page. Press Play to watch it.`,
      /** The same, where the page was made longer so the whole clip is seen: "12 s". */
      addedLonger: (name: string, time: string) =>
        `${name} is on your page, and the page now shows for ${time} so all of it is seen. Press Play to watch it.`,
      inDesign: 'In this design',
      inDesignHint: 'Click one to put it on this page as well.',
      /** "Kitchen before.mp4 · 12 s". */
      file: (name: string, time: string) => `${name} · ${time}`,
      again1: (name: string) => `Add ${name} to this page`,
      title: 'Clip',
      part: 'Which part plays',
      partHint: 'Counted from the start of the clip itself.',
      from: 'From',
      to: 'To',
      ownEnd: 'Back to its own end',
      again: 'Start again when it runs out',
      starts: 'It starts when its page does.',
      fits: 'It plays for as long as its page shows.',
      /** The page ends before the clip does: "5 s", "7 s". */
      cut: (page: string, unseen: string) =>
        `Its page shows for ${page}, so the last ${unseen} of the clip isn’t seen.`,
      /** A button: "Show the page for 12 s". */
      pageToClip: (time: string) => `Show the page for ${time}`,
      /** The clip ends before the page does: "3 s". */
      held: (at: string) =>
        `It runs out ${at} in, then holds its last picture until the page ends.`,
      /** It starts again: how many times it starts, the first included. */
      againSays: (times: number) =>
        times === 2
          ? 'It starts twice before its page ends.'
          : `It starts ${times} times before its page ends.`,
      stills: 'A picture or a PDF shows the clip’s first picture.',
      silent:
        'A clip plays without its own sound for now. For music or a voice, add a sound under Music, on the left.',
      gone: 'This clip isn’t there anymore: its file was deleted. Remove it from the page, or add the clip again.',
      wrongKind: (name: string) =>
        `${name} isn’t a kind of video a design takes. Pick an MP4, MOV or WebM file.`,
      tooBig: (name: string) =>
        `${name} is over 25 MB. Pick a shorter clip, or save it smaller first (720p is plenty for a post).`,
      tooLong: (name: string, time: string, most: string) =>
        `${name} is ${time} long, and a clip can be up to ${most}. Cut it shorter first, or pick another.`,
      cantRead: (name: string) =>
        `${name} couldn’t be played by this browser. Some phone videos (HEVC) can’t be here: save it as an MP4 (H.264) first, or try Chrome or Edge.`,
      failed: (name: string) => `${name} couldn’t be added. Check your connection and try again.`,
      cantPlay:
        'A clip didn’t load, so this is playing with its still picture. Check your connection and press Play again.',
    },
    /**
     * Free videos and music (docs/designstudio.md, "Free videos and music"): free videos under Videos on the left,
     * free music under Music beside it. One that's picked is brought in as the design's own copy.
     */
    stock: {
      /** The two lists in Videos, where free videos are set up. */
      yours: 'Your videos',
      videos: 'Free videos',
      videosSearch: 'Search free videos',
      videosHint: 'Like “coffee” or “city at night”',
      go: 'Search',
      shape: 'Shape of video',
      going: 'Looking…',
      none: (typed: string) => `Nothing found for “${typed}”. Try other words.`,
      noneYet: 'Nothing to show right now. Search for something.',
      /** Nothing found with a category or a filter picked. */
      noneChosen: (typed: string) =>
        typed
          ? `Nothing found for “${typed}” with these choices. Try other words, or fewer choices.`
          : 'Nothing found with these choices. Try another, or fewer choices.',
      more: 'Show more',
      /** Free videos' category, which Coverr sorts its videos into. */
      category: 'Category',
      allCategories: 'All categories',
      /** How the results are ordered: Popular, Newest, Trending. */
      sort: 'Order',
      /** Coverr's own order inside a category: there's no other there. */
      sortInCategory: 'In a category, videos come in Coverr’s own order.',
      noAi: 'Leave out videos made with AI',
      /** Free music's choices, from the songs listed so far, in Coverr's own words. */
      genre: 'Kind of music',
      anyGenre: 'Any',
      instrument: 'Instrument',
      anyInstrument: 'Any',
      /** Read out for a video's button: "Add this video: a plumber fixing a sink, 12 s". */
      addVideo: (title: string, time: string) =>
        `Add this video${title ? `: ${title}` : ''}, ${time}`,
      /**
       * While one is copied in, which can take most of a minute for a video: said aloud, and on the tile or the song
       * itself on screen, so the list doesn't move under the pointer.
       */
      bringingVideo: 'Bringing the video in. It can take a minute.',
      bringingSong: 'Bringing the song in. It can take a minute.',
      /** On the tile being brought in, under its spinner: two short lines in a small box. */
      bringingTile: 'Bringing it in',
      bringingWait: 'Can take a minute',
      /** In place of what a song is like, while it's brought in. */
      bringingSongWait: 'Bringing it in. It can take a minute.',
      /** A free video's play button, read out: "Watch A plumber fixing a sink, larger, 12 s". */
      watch: (title: string, time: string) => `Watch ${title || 'this video'}, larger, ${time}`,
      watchTip: 'Watch it larger',
      /** The bigger look at a free video, before it's added: its title, or this. */
      watchUntitled: 'Free video',
      watchHint:
        'It plays here without sound, the way a clip plays on a page. Add to page brings it in as your design’s own copy, which can take a minute.',
      watchWont:
        'This one won’t play here just now, but you can still add it. Bringing it in can take a minute.',
      watchBusy: 'Another video is coming in. You can add this one once it’s there.',
      addToPage: 'Add to page',
      free: 'Free to use on anything you make, with nothing owed.',
      /** Before the library's name, which is a link: "Free videos come from Coverr." */
      videosFrom: 'Free videos come from',
      musicFrom: 'Free music comes from',
      videosFailed: 'The free videos couldn’t be reached. Check your connection and search again.',
      musicFailed: 'The free music couldn’t be reached. Check your connection and search again.',
      /** The two lists in Music, where free music is set up. */
      yoursSound: 'Your sound',
      music: 'Free music',
      musicSearch: 'Search free music',
      musicHint: 'Like “calm” or “piano”',
      listen: (name: string) => `Listen to ${name}`,
      stop: (name: string) => `Stop ${name}`,
      cantListen: 'This one can’t be heard before it’s picked.',
      /** One that wouldn't play just now: "Morning Light". */
      wontPlay: (name: string) =>
        `${name} wouldn’t play just now. You can still use it, or try it again in a minute.`,
      /** A song's button: short, beside its name in a narrow list, and read out with the song's name. */
      use: 'Use',
      useSays: (name: string) => `Use ${name}`,
      close: 'Close',
      /** For someone who may use Design Studio but not add files to the business's records. */
      notYours:
        'Bringing one in takes being able to change this business’s records. Ask an owner or admin to let you, or to add it.',
      /** One that couldn't be brought in, when the worker gave no reason of its own. */
      failed: 'That one couldn’t be brought in. Check your connection and try again.',
    },
    /** The timeline: the design along time, under the page (docs/designstudio.md, "The timeline"). */
    timeline: {
      title: 'Timeline',
      open: 'Timeline',
      openTitle: 'Show the timeline: when everything moves, and the sound',
      hide: 'Hide the timeline',
      hint: 'Drag a block to change when it happens, or an end of it to change how long it takes.',
      /** The clock: "0:02.40 of 0:12.00". */
      clock: (at: string, of: string) => `${at} of ${of}`,
      whole: (time: string) => `Plays for ${time}`,
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      fit: 'Fit the whole design',
      snap: 'Line up with what’s near',
      snapHint: 'Hold Alt while you drag to put it anywhere.',
      ruler: 'Go to a moment',
      rulerHint: 'Click or drag along here to see any moment of the design.',
      pages: 'Pages',
      sound: 'Sound',
      /** A page's block, read out: "Page 2, shows for 3 s". */
      page: (n: number, time: string) => `Page ${n}, shows for ${time}`,
      pageShowing: (n: number, time: string) =>
        `Page ${n}, the one you’re working on, shows for ${time}`,
      pageEnd: (n: number) => `Drag to change how long page ${n} shows`,
      /** The part of a page's time the page before takes to give way to it. */
      turn: 'The page before gives way to this one',
      nothing: 'Nothing on this page yet. Add something, then choose how it moves under Motion.',
      /** A thing's row, read out. */
      thing: (name: string) => `${name}: pick it`,
      still: 'It doesn’t move. Click to pick it, then choose how it comes in under Motion.',
      keys: 'Arrow keys move it a tenth of a second. With Alt they change how long it takes.',
      comesIn: (name: string, way: string, at: string, takes: string) =>
        `${name} comes in (${way}) ${at} into its page, taking ${takes}`,
      goesOut: (name: string, way: string, at: string, takes: string) =>
        `${name} goes out (${way}) ${at} into its page, taking ${takes}`,
      goesOutAtEnd: (name: string, way: string, takes: string) =>
        `${name} goes out (${way}) as its page ends, taking ${takes}`,
      whileShown: (loop: string) => `${loop} while it shows`,
      start: 'Drag to change when it starts',
      end: 'Drag to change how long it takes',
      /** What a drag is doing, said beside the clock as it's dragged. */
      saysIn: (at: string, takes: string) => `Comes in ${at} in, takes ${takes}`,
      saysOut: (at: string, takes: string) => `Goes out ${at} in, takes ${takes}`,
      saysOutAtEnd: (takes: string) => `Goes out as the page ends, takes ${takes}`,
      saysPage: (n: number, time: string) => `Page ${n} shows for ${time}`,
      saysSoundAt: (at: string) => `The sound starts ${at} in`,
      saysSoundPart: (from: string, to: string) => `Plays from ${from} to ${to} of the sound`,
      saysFadeIn: (time: string) => `Fades in over ${time}`,
      saysFadeOut: (time: string) => `Fades out over ${time}`,
      saysNoFadeIn: 'No fade in',
      saysNoFadeOut: 'No fade out',
      /** A drag that has landed on one of the sound's beats: "Page 2 shows for 3.75 s, on the beat". */
      onBeat: (says: string) => `${says}, on the beat`,
      noSound: 'No sound yet.',
      addSound: 'Add a sound',
      soundGone: 'Its file isn’t there anymore. Add it again under Music, on the left.',
      soundBlock: (name: string, at: string, to: string) =>
        `${name}, heard from ${at} to ${to}. Arrow keys move it a tenth of a second.`,
      soundNever: (name: string) =>
        `${name} starts after the design ends, so it’s never heard. Drag it earlier.`,
      soundStart: 'Drag to cut the start of the sound off, or let it back out',
      soundEnd: 'Drag to change where the sound stops',
      fadeIn: 'Drag to change how long it fades in',
      fadeOut: 'Drag to change how long it fades out',
      again: 'It starts again here',
    },
    words: {
      hint: 'Click one to add it to the page.',
      heading: 'Add a heading',
      subheading: 'Add a subheading',
      body: 'Add a line of body words',
      /** What each starts as, ready to type over. */
      headingText: 'Your heading',
      subheadingText: 'A line that says a little more',
      bodyText: 'A few words about what you do, when, and how to reach you.',
      looks: 'Ready-made looks',
      looksHint:
        'A font, a color and an effect that go together. Click one, then type your own words over it.',
      addLook: (look: string) => `Add words in the ${look} look`,
      details: 'Your details',
      detailsHint: 'Straight from your business settings, so there’s nothing to retype.',
      detailsNone:
        'Add your website and address in Settings → Workspace, and they show here. Your phone number shows once you have one in Settings → Texting & calls.',
      detail: {
        name: 'Business name',
        phone: 'Phone',
        website: 'Website',
        address: 'Address',
        license: 'License number',
      },
      add: (label: string) => `Add ${label.toLowerCase()}`,
      /** Blanks (./blanks.ts): a customer's details, filled in when one is made for each customer. */
      blanks: 'A customer’s details',
      blanksHint:
        'Each adds a blank, like {{person.first_name}}. It fills in when you make one for each customer, from the ⋯ menu.',
      mailing: 'Name and mailing address',
    },
    pictures: {
      hint: 'Click a picture to add it to the page.',
      /** With a frame picked, or a photo grid with an empty frame in it. */
      hintFrame: 'Click a picture to put it in the frame that’s picked.',
      loading: 'Getting your pictures…',
      loadFailed: 'Your pictures didn’t load. Check your connection and open this panel again.',
      uploaded: (n: number) => (n === 1 ? 'Picture uploaded.' : `${n} pictures uploaded.`),
      upload: 'Upload pictures',
      empty: 'No pictures yet. Upload job photos, your team or your truck.',
      making: 'Getting it ready…',
      add: (name: string) => `Add ${name}`,
      manage: 'They’re kept in Your pictures, in Settings → Workspace.',
      /** The two lists, when free photos are on. */
      yours: 'Your pictures',
      free: 'Free photos',
    },
    /** Free photos, inside Pictures (docs/designstudio.md, "Free photos"). */
    photos: {
      search: 'Search free photos',
      searchHint: 'Like “kitchen” or “happy family”',
      go: 'Search',
      shape: 'Shape of photo',
      start: 'Search for a photo. They’re free to use on anything you make, with nothing owed.',
      going: 'Looking…',
      none: (typed: string) => `Nothing found for “${typed}”. Try other words.`,
      more: 'Show more',
      /** Read out for a photo's button: "Add this photo by Ana Lima: a plumber fixing a sink". */
      add: (by: string, alt: string) => `Add this photo by ${by}${alt ? `: ${alt}` : ''}`,
      /** Around the photographer's name and the library's, each a link: "Photo by Ana Lima on Unsplash". */
      by: 'Photo by',
      on: 'on',
      from: (library: string) => `Free photos come from ${library}.`,
      failed: 'The free photos couldn’t be reached. Check your connection and search again.',
    },
    /** AI pictures, inside Pictures (docs/designstudio.md, "AI pictures"). */
    aiPictures: {
      title: 'Make a picture',
      ask: 'What should it show?',
      askHint: 'Like “a clean white van parked outside a brick house, photo”',
      shape: 'Shape of picture',
      make: (price: string) => `Make it (${price})`,
      about: (price: string) =>
        `Takes about a minute and costs ${price}, from your balance. It’s kept in Your pictures. It comes without words: type those on the page.`,
      waiting: 'Making your picture… about a minute. You can keep working.',
      slow: 'Still making it. This one is taking longer than usual.',
      waitingTile: 'Making it…',
      made: 'Your picture is on the page, and in Your pictures.',
      madeElsewhere: 'Your picture is ready, in Your pictures.',
      failed: (why: string) => `It wasn’t made. ${why}`,
      again: 'Try again',
      dismiss: 'OK',
      /** A picture's own, in the panel on the right. */
      cutOutTitle: 'Remove background',
      cutOut: (price: string) => `Remove background (${price})`,
      cutOutHint:
        'Takes the background away and leaves what the picture is of. The new picture is kept in Your pictures beside this one.',
      cuttingOut: 'Removing the background… about half a minute. You can keep working.',
      cutOutDone: 'The background is gone. Undo puts the first picture back.',
      cutOutElsewhere: 'The picture with no background is ready, in Your pictures.',
      cutOutFailed: (why: string) => `The background wasn’t removed. ${why}`,
      /** The Assistant's cards, and what they end with. */
      cardMake: 'Make this picture with AI?',
      cardShows: 'It shows',
      cardShape: 'Shape',
      cardCost: 'Cost',
      cardCostValue: `${AI_PICTURE_PRICE}, from your balance, once it’s made`,
      cardCutOutCostValue: `${CUTOUT_PRICE}, from your balance, once it’s done`,
      asked: 'Your picture is being made. It’ll be in Your pictures in about a minute.',
      cardCutOut: 'Remove this picture’s background?',
      cardNew: 'The new picture',
      cardFirst: 'The first picture',
      cardFirstValue: 'Stays as it is',
      cutOutAsked:
        'The background is being removed. The new picture will be in Your pictures in about half a minute.',
    },
    icons: {
      hint: 'Click an icon to add it to the page.',
      hintBrand: 'Click an icon to add it to the page, in your brand color.',
      search: 'Find an icon',
      searchHint: 'Like phone, star or house',
      all: 'All',
      group: 'Kind of icon',
      none: (typed: string) =>
        `No icon matches “${typed}”. Try a plainer word, like phone, star or house.`,
      add: (name: string) => `Add the ${name} icon`,
    },
    graphics: {
      hint: 'Click a graphic to add it to the page. Put words on top of a seal or a ribbon.',
      hintBrand:
        'Click a graphic to add it to the page, in your brand color. Put words on top of a seal or a ribbon.',
      search: 'Find a graphic',
      searchHint: 'Like ribbon, seal or arrow',
      all: 'All',
      group: 'Kind of graphic',
      none: (typed: string) =>
        `No graphic matches “${typed}”. Try a plainer word, like ribbon, seal or arrow.`,
      add: (name: string) => `Add the ${name} graphic`,
    },
    /** Charts (docs/designstudio.md, "Charts"). */
    charts: {
      hint: 'Click a chart to add it to the page, then type your own names and numbers over ours.',
      lists: 'For a few numbers',
      one: 'For one number',
      add: (name: string) => `Add a ${name.toLowerCase()}`,
    },
    /** Tables (docs/designstudio.md, "Tables"). */
    tables: {
      hint: 'Click a table to add it to the page. Then double-click a cell and type your own words over ours.',
      add: (name: string) => `Add a table: ${name}`,
    },
    /** Frames and photo grids (docs/designstudio.md, "Frames and photo grids"). */
    frames: {
      hint: 'A frame holds a picture in a shape. Click one to add it, then choose its picture.',
      frames: 'Frames',
      grids: 'Photo grids',
      gridsHint:
        'Several frames laid out together. Add one, then click pictures to fill it, one frame after the next.',
      add: (name: string) => `Add a frame: ${name}`,
      addGrid: (name: string) => `Add a photo grid: ${name}`,
    },
    qr: {
      hint: 'A QR code opens a link when someone points their phone’s camera at it. Handy on anything printed.',
      link: 'Where it goes',
      linkHint: 'Like yourbusiness.com/book',
      add: 'Add the QR code',
      yours: 'Your links',
      website: 'Your website',
      phone: 'Call your number',
      paste:
        'For a booking page, a form or a review page, copy its link where you share it and paste it here.',
      needed: 'Type or paste the link the code should open.',
      tooLong: (most: number) =>
        `Keep the link under ${most} letters, so the code stays easy to scan.`,
      test: 'Before you print, point your phone’s camera at the code on screen to check it opens the right page.',
    },
    shapes: {
      hint: 'Click one to add it to the page.',
      /** Each tile's name: a box, a rounded box, a circle, a line, then the drawn shapes. */
      ...SHAPE_STARTER_NAMES,
    },
    kit: {
      hint: 'Your logos, colors and fonts, ready to use.',
      logo: 'Logo',
      addLogo: 'Add your logo',
      noLogo: 'No logo yet. Add one in Settings → Workspace → Brand kit.',
      moreLogos: 'More logos',
      addMoreLogo: (n: number) => `Add logo ${n}`,
      color: 'Color',
      noColor: 'No brand color yet. Pick one in Settings → Workspace → Brand kit.',
      useColor: 'Use on what’s picked',
      moreColors: 'More colors',
      moreColorsHint: 'Click one to use it on what’s picked.',
      useMoreColor: (hex: string) => `Use ${hex} on what’s picked`,
      font: 'Font',
      ownFont: 'HandsFreeOS’s own font, until you pick one in Settings → Workspace → Brand kit.',
      useFont: 'Use on the words picked',
      headingFont: 'Heading font',
      noHeadingFont:
        'Headings use your font, until you pick a heading font in Settings → Workspace → Brand kit.',
      background: 'Page color',
      change: 'Change your brand kit',
    },
    layers: {
      hint: 'What’s on the page, the front first.',
      empty: 'Nothing on the page yet.',
      locked: 'Locked',
      grouped: 'In a group',
      lock: (name: string) => `Lock ${name}`,
      unlock: (name: string) => `Unlock ${name}`,
    },

    /**
     * The two tabs along the top of the panel on the right, where a design can move: how what's picked looks, and
     * how it moves when the design plays.
     */
    side: {
      label: 'What’s picked',
      tabs: 'What this panel shows',
      look: 'Look',
      lookSays: 'How it looks: its size, its place and its colors',
      motion: 'Motion',
      motionSays: 'How it moves when the design plays',
    },

    /** The panel on the right: what's picked, and what can be changed about it. */
    panel: {
      addBlank: 'Add a customer’s detail',
      addBlankPick: 'Pick a detail…',
      addBlankHint:
        'It goes at the end of these words as a blank, and fills in when you make one for each customer.',
      nothing: 'Nothing picked',
      nothingHint:
        'Click something on the page to change it, or add words, a picture or a shape from the left.',
      page: 'The page',
      text: 'Words',
      image: 'Picture',
      clip: 'Video clip',
      /** Under a clip's Look boxes: where the rest of what it can be told is. */
      clipMore: 'Which part of the clip plays is under Motion.',
      logo: 'Logo',
      shape: 'Shape',
      line: 'Line',
      icon: 'Icon',
      graphic: 'Graphic',
      chart: 'Chart',
      table: 'Table',
      qr: 'QR code',
      photo: 'Photo',
      /** With several things picked. */
      several: (n: number) => `${n} things picked`,
      severalHint:
        'Drag them to move them together. Hold Shift and click a thing to pick it too, or to let it go.',
      group: 'Group',
      ungroup: 'Ungroup',
      groupHint: 'Grouped things are picked, moved and resized as one.',
      inGroup: 'Part of a group. Click it on the page to pick the whole group.',
      /** A picture's own. */
      crop: 'Crop',
      showAll: 'Show all of it',
      cropHint: 'Or double-click the picture on the page.',
      frame: 'Cut to',
      frameBox: 'Its box',
      frameOval: 'A circle',
      /** The drawn shapes a picture can be cut to, after its box and a circle. */
      frameMore: 'Another shape',
      frameMorePick: 'Pick a shape…',
      /** A frame's own: a shape that holds a picture. */
      emptyFrame: 'Empty frame',
      framed: 'Picture in a frame',
      frameHint: 'This frame waits for a picture. Choose one, and it’s cut to this shape.',
      frameChoose: 'Choose a picture',
      frameChooseHint: 'Or double-click the frame on the page.',
      frameAnother: 'Choose another picture',
      frameTakeOut: 'Take the picture out',
      framePart: 'Choose the part that shows',
      framePartHint:
        'Or double-click it on the page. Make the frame any shape you like: its picture is never stretched.',
      frameShape: 'Shape',
      /** A chart's own. */
      chartKind: 'Kind of chart',
      chartData: 'Names and numbers',
      chartName: 'Name',
      chartNumber: 'Number',
      chartNameOf: (row: number) => `Name ${row}`,
      chartNumberOf: (row: number) => `Number ${row}`,
      chartRemove: (row: number) => `Take out row ${row}`,
      chartAdd: 'Add a row',
      chartFull: (most: number) => `A chart holds up to ${most} numbers.`,
      chartPaste: 'Copied rows from a spreadsheet? Paste them into a Name box to fill every row.',
      chartPasted: (rows: number) => `${rows} ${rows === 1 ? 'row' : 'rows'} filled in.`,
      chartOf: 'Out of',
      chartOfHint: 'Leave it empty to show a percent.',
      chartOfDots: (most: number) => `A whole number, up to ${most}: one dot for each.`,
      chartShow: 'What shows',
      chartNames: 'Names',
      chartNumbers: 'Numbers',
      chartBefore: 'Before a number',
      chartBeforeHint: '$',
      chartAfter: 'After a number',
      chartAfterHint: '%',
      chartColor: 'Color',
      chartMany: 'A color for each one',
      chartInk: 'Color of its words',
      chartFont: 'Font',
      chartScale: 'Size of its words',
      /** A table's own. */
      tableCells: 'Rows and columns',
      tableType:
        'Double-click a cell on the page to type in it. Tab goes to the next cell, and Esc is done.',
      tableTyping: (row: number, col: number) => `Typing in row ${row}, column ${col}.`,
      tableRows: 'Rows',
      tableCols: 'Columns',
      tableRowMore: 'Add a row',
      tableRowLess: 'Take out the last row',
      tableColMore: 'Add a column',
      tableColLess: 'Take out the last column',
      tableRowHere: 'Add a row under this one',
      tableColHere: 'Add a column after this one',
      tableRowOut: 'Take out this row',
      tableColOut: 'Take out this column',
      tableRowsFull: (most: number) => `A table holds up to ${most} rows.`,
      tableColsFull: (most: number) => `A table holds up to ${most} columns.`,
      tableLook: 'How it looks',
      tableHeader: 'First row',
      tableHeaders: {
        none: 'Like the rest',
        bold: 'A heading, in bold',
        fill: 'A heading, on your color',
      },
      tableSide: 'First column in bold',
      tableStripes: 'Striped rows',
      tableLines: 'Lines',
      tableLinesOf: {
        none: 'None',
        rows: 'Between rows',
        grid: 'Round every cell',
        box: 'Round the table',
      },
      tableAligns: 'Where each column’s words sit',
      tableAlignOf: (col: number, how: string) => `Column ${col}: ${how}. Click to change.`,
      tableAlignNames: { left: 'on the left', center: 'in the middle', right: 'on the right' },
      tableColor: 'Color',
      tableInk: 'Color of its words',
      tableFont: 'Font',
      tableSize: 'Size of its words',
      /** Said over the cell being typed in, to a screen reader. */
      tableCell: (row: number, col: number) => `Row ${row}, column ${col}`,
      /** Words' own. */
      effect: 'Effect',
      effectNone: 'None',
      effectColor: 'Effect color',
      effectAmount: 'How much',
      effectAmountValue: (percent: number) => `${percent}%`,
      curve: 'Curve',
      /** How far words bend, said beside the slider: `percent` is how far round a circle, either way. */
      curveValue: (percent: number) =>
        percent === 0
          ? 'Straight'
          : Math.abs(percent) >= 100
            ? percent > 0
              ? 'A full ring'
              : 'A full ring, underneath'
            : percent > 0
              ? `Arches ${percent}%`
              : `Dips ${-percent}%`,
      curveHint:
        'Slide right to arch the words and left to dip them. All the way is a full ring, for words round a logo.',
      wave: 'Wavy',
      /** How wavy words are, said beside the slider: `percent` of as high as waves go, either way. */
      waveValue: (percent: number) =>
        percent === 0
          ? 'Not wavy'
          : percent > 0
            ? `Wavy ${percent}%`
            : `Wavy ${-percent}%, down first`,
      waveHint: 'Slide right for waves that rise first, and left for waves that fall first.',
      waves: 'How many waves',
      wavesValue: (count: number) => (count === 1 ? '1 wave' : `${count} waves`),
      curveStraight: 'Straighten',
      /** A shape's and words' own: depth, a turn and a shadow (./threed.ts). */
      threeD: '3D',
      threeDOn: 'Make it 3D',
      threeDHint: 'Gives it depth, turned a little so a side shows, over a soft shadow.',
      threeDWords: 'Words in 3D show without an effect.',
      threeDDepth: 'Depth',
      threeDDepthValue: (percent: number) => `${percent}%`,
      threeDTurn: 'Turn',
      /** How far a face is turned, said beside the slider: `degrees` below 0 is to the left. */
      threeDTurnValue: (degrees: number) =>
        degrees === 0 ? 'Straight on' : `${Math.abs(degrees)}° ${degrees < 0 ? 'left' : 'right'}`,
      threeDTurnHint: 'Slide left to turn it to the left and right to turn it to the right.',
      threeDTilt: 'Tilt',
      /** How far a face is tipped, said beside the slider: `degrees` below 0 is down. */
      threeDTiltValue: (degrees: number) =>
        degrees === 0 ? 'Level' : `${Math.abs(degrees)}° ${degrees < 0 ? 'down' : 'up'}`,
      threeDTiltHint: 'Slide right to tip it up and left to tip it down.',
      threeDStraight: 'Seen straight on, no depth shows. Turn it or tilt it a little.',
      threeDColor: 'Side color',
      threeDOwnColor: 'A shade of its own color. Pick another here.',
      threeDUseOwn: 'Use a shade of its own color',
      threeDShadow: 'Shadow under it',
      threeDShadowValue: (percent: number) => (percent === 0 ? 'None' : `${percent}%`),
      /** A QR code's own. */
      link: 'Where it goes',
      linkBad: 'A QR code needs a link to open.',
      behind: 'Behind the code',
      noBehind: 'Nothing behind it',
      behindHint: 'With nothing behind it, a code only scans on a pale page.',
      font: 'Font',
      brandFont: 'Brand font',
      headingFont: 'Heading font',
      /** The font list: each font in its own letters, tried on the page as the pointer rests on it. */
      fontFind: 'Find a font',
      fontTry: 'Rest on a font to see your words in it. Click one to keep it.',
      fontNone: (said: string) => `No font here is called “${said}”.`,
      /** A locked thing's notice at the top of the panel. */
      lockedNote: 'Locked: it can’t be moved, resized or turned.',
      lockedNoteAll: 'Locked: they can’t be moved, resized or turned.',
      size: 'Size',
      weight: 'Weight',
      bold: 'Bold',
      italic: 'Italic',
      underline: 'Underline',
      alignLeft: 'Line up words on the left',
      alignCenter: 'Center the words',
      alignRight: 'Line up words on the right',
      lineHeight: 'Line spacing',
      color: 'Color',
      fill: 'Fill',
      noFill: 'No fill',
      outline: 'Outline',
      noOutline: 'No outline',
      thickness: 'Thickness',
      corners: 'Rounded corners',
      opacity: 'See-through',
      /** How see-through: "Solid", "40% see-through". */
      opacityValue: (percent: number) => (percent <= 0 ? 'Solid' : `${percent}% see-through`),
      letterSpacing: 'Letter spacing',
      brandColor: 'Your brand color',
      kitColor: 'From your brand kit',
      /** Said under a color or a font that follows the brand kit. */
      follows: 'Follows your brand kit: it changes when the kit does.',
      ownColor: 'Another color',
      ownColorHint: 'Like #2d69d8',
      brandFirst: 'Your brand color comes first.',
      lineUp: 'Line up on the page',
      order: 'In front or behind',
      forward: 'Bring forward',
      back: 'Send back',
      front: 'Bring to the front',
      toBack: 'Send to the back',
      lock: 'Lock',
      unlock: 'Unlock',
      copy: 'Copy',
      remove: 'Remove',
      editWords: 'Double-click the words on the page to type over them.',
      /**
       * A thing's size, place and angle, to read and to type: in pixels on a design to post and inches on one to
       * print, unless the person has picked the other (Show sizes in).
       */
      sizePlace: (unit: 'px' | 'in') => `Size and place, in ${unit === 'in' ? 'inches' : 'pixels'}`,
      /** The switch between the two measures, and what each is called on it. */
      showIn: 'Show sizes in',
      units: { px: 'Pixels', in: 'Inches' },
      /** Said under the switch while sizes show in the measure the page isn't its own: how the two meet. */
      showInNote: (own: 'px' | 'in') =>
        own === 'in'
          ? 'This page is measured in inches. An inch is 96 pixels here.'
          : 'This page is measured in pixels. 96 pixels make an inch here.',
      /** The page's size in the measure sizes show in, when that isn't its own: "That’s 816 × 1056 pixels." */
      pageIn: (width: number, height: number, unit: 'px' | 'in') =>
        `That’s ${width} × ${height} ${unit === 'in' ? 'inches' : 'pixels'}.`,
      width: 'Width',
      height: 'Height',
      length: 'Length',
      x: 'X',
      xHint: 'How far its corner is from the page’s left edge',
      y: 'Y',
      yHint: 'How far its corner is from the page’s top edge',
      angle: 'Angle',
      angleHint: 'How far it’s turned, in degrees',
      keepShape: 'Keep its shape: its width and height change together',
      keepsShape: 'It always keeps its shape. Crop a picture to change its shape.',
      /** A graphic's colors beside its main one, for one drawn in two or three. */
      color2: 'Second color',
      color3: 'Third color',
      lockX: 'Lock X: it can’t be moved left or right',
      lockY: 'Lock Y: it can’t be moved up or down',
      lockTurn: 'Lock the angle: it can’t be turned',
      fitWords: 'Fit box to words',
      fitWordsHint: 'Makes the box as wide as its words. The words stay where they are.',
      /** The same for several things picked, or a group: the box they fill together. */
      xHintAll: 'How far their left side is from the page’s left edge',
      yHintAll: 'How far their top is from the page’s top edge',
      angleHintAll: 'How far they’re turned, in degrees. They turn together, about their middle.',
      keepsShapeAll: 'Things resized together always keep their shapes.',
      lockXAll: 'Lock X: they can’t be moved left or right',
      lockYAll: 'Lock Y: they can’t be moved up or down',
      lockTurnAll: 'Lock the angle: they can’t be turned',
      fitWordsAll: 'Fit boxes to words',
      fitWordsAllHint:
        'Makes every box of words here as wide as its words. The words stay where they are.',
    },
    /** The menu a right-click on the page opens. */
    menu: {
      label: 'What to do with what’s picked',
      pickAll: 'Pick everything on the page',
      paste: 'Paste',
    },
    guide: {
      centered: 'Centered on the page',
      centeredAcross: 'Centered side to side',
      centeredDown: 'Centered top to bottom',
    },
    pageLabel:
      'The page. Click a thing to pick it and drag to move it, or nudge it with the arrow keys. Hold Shift and click to pick several, or drag a box round them. Right-click for a menu. Double-click words, or press Enter, to type over them. Double-click a picture to crop it.',
    /** Crop: the part of a picture that shows (docs/designstudio.md, "Cropping a picture"). */
    crop: {
      title: 'Crop the picture',
      sub: 'Drag the box to the part you want to show. Drag a corner to make it bigger or smaller.',
      shape: 'Shape',
      box: 'The part that shows. The arrow keys move it; with Shift held they change its size.',
      corner: 'Drag to change the size of the part that shows',
      done: 'Crop',
      whole: 'Show all of it',
      /** For a picture in a frame: the box keeps the frame's own shape. */
      titleFrame: 'Choose the part that shows',
      subFrame:
        'Drag the box to the part you want in the frame. It keeps the frame’s shape. Drag a corner to make it bigger or smaller.',
      doneFrame: 'Show this part',
      wholeFrame: 'Show as much as fits',
      loading: 'Getting the picture…',
      loadFailed: 'The picture didn’t load. Check your connection and open this again.',
    },
    typeHere: 'Type your words',

    /** The strip of pages under the page: both sides of a card, a carousel's slides, a newsletter's pages. */
    pages: {
      label: 'Pages',
      page: (n: number) => `Page ${n}`,
      of: (n: number, of: number) => `Page ${n} of ${of}`,
      add: 'Add a page',
      copy: 'Copy this page',
      remove: 'Remove this page',
      earlier: 'Move this page earlier',
      later: 'Move this page later',
      full: (most: number) => `A design holds up to ${most} pages. Remove one to add another.`,
      removed: (n: number) => `Page ${n} was removed. Undo brings it back.`,
    },
  },

  /** The Download box. */
  download: {
    title: 'Download',
    sub: (name: string, size: string) => `${name} · ${size}`,
    kind: 'File type',
    png: 'PNG',
    pngHint: 'Sharpest. Best for posting.',
    jpg: 'JPG',
    jpgHint: 'A smaller file. Best for email.',
    pdf: 'PDF',
    pdfHint: 'Every page in one file. Best for a print shop.',
    /** Which pages, on a design with more than one. */
    which: 'Pages',
    allPages: (n: number) => `All ${n} pages`,
    thisPage: (n: number) => `Page ${n} only`,
    /** Said when several pictures come down together. */
    zipped: (n: number) => `${n} pictures, one for each page, in one zip file.`,
    clear: 'See-through background',
    clearHint:
      'Leaves the page’s own color out, so the design sits on whatever is behind it: a logo on a photo, say.',
    edges: 'Print edges',
    edgesHint:
      'Carries the picture an eighth of an inch past the cut on every side, with marks where to cut. Ask your print shop whether they want them.',
    /** "2 pages, 300 dots an inch" */
    pdfComesOut: (pages: number, dpi: number | null) =>
      `${count(pages, 'page', 'pages')}${dpi ? `, ${dpi} dots an inch` : ''}`,
    /** "2550 × 3300 pixels, 300 dots an inch" or "1080 × 1350 pixels". */
    comesOut: (width: number, height: number, dpi: number | null) =>
      `${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels${dpi ? `, ${dpi} dots an inch` : ''}`,
    /** Pictures of pages that aren't all one size. */
    comesOutEach: 'Each page comes out at its own size',
    lessSharp: (dpi: number) =>
      `A design this big downloads at ${dpi} dots an inch, not ${DOWNLOAD_DPI}, so the file opens everywhere. That’s still sharp from a few steps back.`,
    go: (kind: 'png' | 'jpg' | 'pdf' | 'video') =>
      kind === 'video' ? 'Download video' : `Download ${kind.toUpperCase()}`,
    working: 'Drawing it…',
    done: (file: string) => `${file} is in your downloads.`,
    /** Keeping it in Your pictures, so it can go in a campaign email, a form or a booking page. */
    keep: 'Save to Your pictures',
    keepHint:
      'Then add it to a campaign email as a picture, above some words and a button: an email of only a picture often lands in spam.',
    keeping: 'Saving it…',
    kept: (name: string) => `${name} is in Your pictures.`,
    /** Said when HandsFreeOS is asked to draw it (the Assistant): it's there in about a minute. */
    keepAsked: (name: string) => `${name} will be in Your pictures in about a minute.`,
    keepFailed: 'It couldn’t be saved to Your pictures. Check your connection and save it again.',
    keepNotYours:
      'Only people who can change the business’s pages can add to Your pictures. Download it, or ask an owner or admin to save it.',
    failed:
      'The file couldn’t be drawn. A picture in it may not have loaded: check your connection, reload the page and download again.',
    /** A video (docs/designstudio.md, "A video"): the design playing, as a file. */
    video: 'Video',
    videoHint: 'The design, playing. Best for reels and stories.',
    /** On a design with more than one page. */
    videoAll: (n: number) => `All ${n} pages, one after another`,
    /** "1,080 × 1,350 pixels, 10 s long" */
    videoComesOut: (width: number, height: number, time: string) =>
      `${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels, ${time} long`,
    /** Said when nothing would move in it. */
    videoStill:
      'Nothing here moves yet, so the video will show it standing still. Pick how things come in under Motion, on the right.',
    /** Said while the browser is asked what it can make. */
    videoChecking: 'Checking what this browser can make…',
    videoWebm:
      'This browser makes a WebM video, which some apps won’t take. Chrome and Edge on a computer make an MP4.',
    videoCant:
      'This browser can’t make a video. Open this design in Chrome or Edge on a computer and download it there.',
    videoTooLong: (time: string, most: string) =>
      `A video can be up to ${most} long, and this would be ${time}. Give its pages fewer seconds under Motion, or make a video of one page.`,
    /** "Making your video… 42%" */
    videoWorking: (percent: number) => `Making your video… ${percent}%`,
    videoProgress: 'How much of the video is made',
    videoStop: 'Stop',
    videoStopped: 'Stopped. No video was made.',
    /** After the size and length, for a design with a sound that the video will have: "…, 10 s long, with its sound". */
    videoWithSound: 'with its sound',
    videoSoundGone:
      'This design’s sound isn’t there anymore, so the video will have none. Add the sound again under Music, on the left.',
    videoNoSound:
      'This browser can’t put sound in a video, so this one will be silent. Chrome and Edge on a computer make it with its sound.',
    videoSoundSome:
      'This browser makes the sound in a way some phones and apps won’t play. Chrome and Edge on a Windows or Mac computer make one that plays everywhere.',
    videoSoundFailed:
      'The design’s sound didn’t load, so no video was made. Check your connection and try again.',
    videoSoundUnread:
      'This browser can’t read the design’s sound, so no video was made. Try Chrome or Edge on a computer, or add the sound again as an MP3.',
    /** A video clip on the design that this browser can't read a picture at a time: "Kitchen before.mp4". */
    videoClipUnread: (name: string) =>
      `This browser couldn’t read ${name}, so a video with it can’t be made here. Try Chrome or Edge on a computer, or save the clip as an MP4 (H.264) and add it again.`,
    videoFailed:
      'The video couldn’t be made. A picture in it may not have loaded, or the browser ran short of memory: reload the page and try again, or make a video of one page.',
  },
  /** See it on a product (docs/designstudio.md, "On a product"): a page of the design on a T-shirt, a mug and more. */
  mockup: {
    open: 'See it on a product',
    title: 'See it on a product',
    sub: (name: string) =>
      `${name} on a T-shirt, a mug, a sign and more, to show a customer before anything is printed.`,
    product: 'Product',
    size: 'How big the design is',
    /** Beside the slider: "85%". */
    sizeSays: (percent: number) => `${percent}%`,
    /** Which page, on a design with more than one. */
    page: 'Page',
    pageN: (n: number) => `Page ${n}`,
    drawing: 'Drawing it…',
    drawFailed:
      'It couldn’t be drawn. A picture in the design may not have loaded: check your connection, close this and open it again.',
    go: 'Download picture',
    working: 'Drawing it…',
    /** "1,600 × 1,200 pixels" under the picture: what comes down. */
    comesOut: (width: number, height: number) =>
      `Downloads as a PNG, ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels.`,
    /** Said under the buttons: it's a drawing, not a proof. */
    note: 'A drawing to show what it could look like. A printer’s colors, and where exactly it prints, will differ a little.',
  },
  /** Earlier versions: a design as it was, to look at and bring back. */
  versions: {
    open: 'Earlier versions',
    title: 'Earlier versions',
    sub: (name: string) =>
      `${name} as it was. Bring one back and it takes the place of what’s there now, which is kept here too.`,
    loading: 'Getting its earlier versions…',
    loadFailed: 'Its earlier versions didn’t load. Check your connection and open this again.',
    emptyTitle: 'No earlier versions yet',
    empty:
      'One is kept each time you come back to a design after a break, and before an earlier one is brought back.',
    listLabel: 'Earlier versions, the newest first',
    by: (who: string | null) => who ?? 'Someone who has left the business',
    whys: {
      sitting: 'As it was left',
      restore: 'Before an earlier version came back',
    },
    pages: (n: number) => count(n, 'page', 'pages'),
    drawing: 'Drawing it…',
    drawFailed: 'This version’s picture didn’t draw. It can still be brought back.',
    restore: 'Bring this version back',
    restoring: 'Bringing it back…',
    restored: (name: string) =>
      `${name} is back to that version. The one it replaced is in Earlier versions.`,
    failed: 'It couldn’t be brought back. Check your connection and try again.',
    kept: (n: number) => `A design keeps its newest ${n} versions.`,
    unsaved:
      'Your last changes couldn’t be saved, so nothing was brought back. Try again in a moment.',
  },

  /** Make one for each customer: one design, with each customer's details in its blanks (./blanks.ts). */
  many: {
    open: 'Make one for each customer',
    title: 'Make one for each customer',
    sub: (name: string) =>
      `Each customer gets their own copy of ${name}, with their details in its blanks.`,
    noBlanks:
      'This design has no blanks yet, so every copy comes out the same. To put each customer’s name or address on it, close this and open Words → A customer’s details.',
    fills: (labels: readonly string[]) => `It fills in: ${labels.join(', ')}.`,
    who: 'Who gets one',
    search: 'Search customers',
    anyTag: 'Any tag',
    everyone: 'Everyone',
    leads: 'Leads',
    clients: 'Clients',
    tickShown: (n: number) => (n === 1 ? 'Tick the one shown' : `Tick all ${n} shown`),
    untick: 'Untick all',
    more: 'Show more',
    none: 'No customers match. Try another name, or pick Any tag.',
    loading: 'Getting your customers…',
    loadFailed:
      'Your customers didn’t load. Check your connection, then close this and open it again.',
    picked: (n: number) =>
      n === 0 ? 'Nobody picked yet' : `${count(n, 'customer', 'customers')} picked`,
    full: (most: number) =>
      `A design is made for up to ${most} customers at a time. Make these, then come back for the rest.`,
    preview: 'How it comes out',
    previewOf: (name: string, at: number, of: number) => `${name} · ${at} of ${of}`,
    previewNone: 'Tick a customer to see their copy.',
    previewFailed: 'This copy couldn’t be shown. It will still be made.',
    noName: 'No name',
    drawingOne: 'Drawing their copy…',
    previous: 'The one before',
    next: 'The next one',
    missing: (who: readonly string[], label: string) => {
      const what = label.toLowerCase();
      if (who.length === 1) return `${who[0]} has no ${what} on file. It’s left out of their copy.`;
      const more = who.length - 3;
      const names = who.slice(0, 3).join(', ');
      return `${who.length} have no ${what} on file (${names}${more > 0 ? ` and ${more} more` : ''}). It’s left out of their copies.`;
    },
    missingFix:
      'To write something in its place, type the blank like {{person.first_name | default:"neighbor"}}.',
    get: 'What you get',
    pdf: 'One PDF',
    pdfHint: (pages: number) =>
      pages === 1 ? 'One page, ready to print.' : `${pages} pages in one file, ready to print.`,
    zip: 'Pictures',
    zipHint: (pictures: number) =>
      pictures === 1
        ? 'One JPG picture, named for its customer.'
        : `${pictures} JPG pictures in one zip file, each named for its customer.`,
    files: 'On each one’s page',
    filesHint: 'A PDF under Files on each customer’s page, and on their timeline.',
    tooManyPages: (pages: number, most: number) =>
      `That’s ${pages} pages, and one download holds up to ${most}. Untick some customers, or pick On each one’s page.`,
    pickFirst: 'Tick at least one customer first.',
    go: { pdf: 'Download the PDF', zip: 'Download the pictures', files: 'Put it on each page' },
    drawing: (at: number, of: number) => `Drawing ${at} of ${of}…`,
    asking: 'Asking for them…',
    done: (file: string) => `${file} downloaded.`,
    asked: (n: number, file: string, what: string) =>
      n === 1
        ? `${file} will be on that ${what}’s page in about a minute.`
        : `${file} will be on each of those ${n} pages in a few minutes.`,
    gone: (n: number) =>
      n === 1
        ? 'One of them isn’t there anymore, so they were left out.'
        : `${n} of them aren’t there anymore, so they were left out.`,
    failed: 'They couldn’t be made. Check your connection and try again.',
    unsaved: 'Your last changes couldn’t be saved, so nothing was made. Try again in a moment.',
    /** A copy's file name: "Thank-you card - Maria Lopez". */
    copyName: (design: string, who: string) => `${design} - ${who}`,
    /** The one file that holds them all: "Thank-you card (12 customers)". */
    allName: (design: string, n: number) => `${design} (${count(n, 'customer', 'customers')})`,
  },

  /** Put on a customer: the design as a file on a customer's or a company's page. */
  attach: {
    open: 'Put on a customer',
    title: 'Put on a customer',
    sub: (name: string) =>
      `${name} goes on their page as a file, under Files and on their timeline. Changing the design later doesn’t change the file.`,
    who: 'Customer or company',
    kind: 'As',
    pdf: 'PDF',
    pdfHint: (pages: number) =>
      pages > 1 ? `All ${pages} pages, in one file.` : 'One file that opens anywhere.',
    png: 'PNG',
    pngHint: (pages: number) => (pages > 1 ? 'The first page only, as a picture.' : 'A picture.'),
    pickFirst: 'Pick a customer or a company first.',
    blanks:
      'The blanks on this design are filled in with their details. On a company’s file, a person’s details are left out.',
    go: 'Put it there',
    working: 'Asking for it…',
    asked: (file: string, on: string) => `${file} will be on ${on}’s page in about a minute.`,
    see: 'Open their page',
    failed: 'It couldn’t be put there. Check your connection and try again.',
    unsaved: 'Your last changes couldn’t be saved, so nothing was sent. Try again in a moment.',
  },

  /** Make it an email: the design as a campaign email's blocks, its words still words (./email.ts). */
  email: {
    open: 'Make it an email',
    title: 'Make it an email',
    sub: (name: string) =>
      `${name} becomes a campaign email you can still change: its words stay words and its buttons stay buttons.`,
    rows: 'An email shows things one under the other, so the design comes out in rows. Words laid over a photo stay part of the photo. iPhones and Apple Mail show its fonts; Gmail and Outlook show common ones like them.',
    which: 'Put it in',
    none: 'There’s no email campaign being written. Start one in Campaigns, then come back, or use Use a design in its email.',
    toCampaigns: 'Go to Campaigns',
    replaces: 'It takes the place of what that email says now. The subject stays.',
    links: 'Where each button goes',
    linkHint: 'A web address starting https://, a phone number as tel:, or an email as mailto:.',
    blanks:
      'A customer’s first name, last name, full name, email, phone and city fill in for each person the campaign goes to. Their other details are left out, and a blank inside a part that becomes a picture shows what it says for someone with none.',
    pictures: (n: number) =>
      n === 1
        ? 'One part becomes a picture, kept in Your pictures.'
        : `${n} parts become pictures, kept in Your pictures.`,
    noWords:
      'Nothing on this design can stay as words: it’s all pictures, or words laid over a photo. An email of only pictures often lands in spam. Add some words below the photo, then make it an email again.',
    cantKeep:
      'Parts of this design become pictures, and only people who can change the business’s pages can add to Your pictures. Ask an owner or admin to make it an email.',
    cantChange:
      'Only people who manage campaigns can change a campaign’s email. Ask an owner or admin of this business.',
    badLink: (label: string) =>
      `Type where “${label}” goes: a web address starting https://, tel: and a phone number, or mailto: and an email.`,
    go: 'Make the email',
    measuring: 'Reading the design…',
    drawing: (at: number, of: number) => `Drawing picture ${at} of ${of}…`,
    saving: 'Putting it in the email…',
    done: (campaign: string) => `It’s in the email for ${campaign}.`,
    open2: 'Open the campaign',
    failed:
      'The email couldn’t be made. A picture in the design may not have loaded: check your connection, reload the page and try again.',
    pictureSlow:
      'A picture is taking a long time to be ready in Your pictures. Try again in a minute.',
    /** The panel in a campaign's email, from Design Studio. */
    use: 'Use a design',
    useTitle: 'Use a design',
    useSub:
      'Pick a design from Design Studio. Its words stay words and its buttons stay buttons; it takes the place of the blocks below until you save.',
    useNone: 'There are no designs yet. Make one in Design Studio first.',
    using: 'Making it into blocks…',
    used: (name: string) =>
      `${name} is in the email. Check each button’s web address, then save the email.`,
  },

  /**
   * The phone's screens (docs/designstudio.md, "On the phone"): Designs, and one design with its pages, Share and its
   * words. Starting a design and moving things about stay on a computer, and the screens say so.
   */
  phone: {
    more: 'Flyers, posts and cards: see them, share them, change their words',
    needsSignal: (screen: string) => `${screen} needs signal. Try again when you’re back online.`,
    tryAgain: 'Try again',
    loading: 'Loading…',
    intro:
      'Open a design to see it, share it or change its words. To start one or move things about, use Design Studio on a computer.',
    search: 'Search designs',
    emptyTitle: 'No designs yet',
    empty:
      'Designs are started on a computer: open Design Studio there and press New design. They show here to share and to reword.',
    noMatch: (typed: string) => `No design has “${typed}” in its name. Try another word.`,
    showMore: 'Show more',
    noPicture: 'Open it to see it',
    openLabel: (name: string) => `Open ${name}`,
    /** One design. */
    drawing: 'Drawing it…',
    pictureOf: (name: string, page: number, pages: number) =>
      pages > 1 ? `${name}, page ${page} of ${pages}` : name,
    page: (n: number, of: number) => `Page ${n} of ${of}`,
    pageBefore: 'Page before',
    pageNext: 'Next page',
    changedBy: (when: string, who: string | null) =>
      who ? `Changed ${when} by ${who}` : `Changed ${when}`,
    share: 'Share',
    sharePage: 'Share this page',
    sharing: 'Getting it ready…',
    shareHint:
      'It goes as a picture. For a PDF, or a print shop’s edges, download it from Design Studio on a computer.',
    noSharing: 'This phone can’t share files. Open the design on a computer and download it there.',
    template: 'Template',
    words: {
      title: 'Words',
      about:
        'Change what a box says. Everything else stays where it is. Longer words take more room, so look at the picture after you save.',
      none: 'This page has no words on it.',
      kinds: { heading: 'Heading', subheading: 'Subheading', body: 'Words' },
      locked: 'Locked. Unlock it in Design Studio on a computer to change its words.',
      save: 'Save words',
      saved: (boxes: number) =>
        boxes === 1 ? 'The words were changed.' : `${boxes} boxes of words were changed.`,
      undo: 'Undo',
      undone: 'The words are back as they were.',
      empty:
        'A box of words can’t be left empty here. Type a few words in it, or take the box off the page in Design Studio on a computer.',
      tooLong: (most: number) =>
        `That’s too many words for one box. Keep it under ${most.toLocaleString('en-US')} letters.`,
    },
  },
} as const;

/** A downloaded design's file name: its own name, without what a file name can't hold. "Fall flyer.png". */
export function designFileName(
  name: string,
  kind: 'png' | 'jpg' | 'pdf' | 'zip' | 'mp4' | 'webm',
): string {
  const base = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'Design'}.${kind}`;
}

/** One page of a design kept as a picture: "Fall flyer.png", or "Fall flyer page 2.png" past the first. */
export function designPictureName(name: string, page: number): string {
  const file = designFileName(name, 'png');
  return page > 1 ? file.replace(/\.png$/, ` page ${page}.png`) : file;
}

const mb = (bytes: number) => Math.round(bytes / 1000);

/** Why something is refused, and what to do about it. Clients branch on the rule, never on these words. */
export const DESIGN_REFUSALS = {
  settingUp:
    'Design Studio is still setting up in this business. Give it a minute, then try again.',
  gone: 'That design isn’t here. It may have been removed: an owner or admin can bring a removed design back from Search everything, under Archived.',
  picturesNotYours:
    'Only people who can change the business’s pages can upload pictures. Pick one that’s already in Your pictures, or ask an owner or admin to upload it.',
  nameEmpty: 'Give the design a name.',
  sizeNeeded:
    'Pick a size for the design: a ready one, or your own width and height in inches or pixels.',
  notTemplate: 'That isn’t one of your templates. Open Templates in Design Studio and pick one.',
  starterGone:
    'That ready-made template isn’t here. Open Templates in Design Studio and pick one from the list.',
  alreadyTemplate: 'That’s already a template. To copy it, choose Make a copy.',
  reviewGone:
    'That review isn’t here anymore. It may have been taken down where it was posted. Open Reviews to see the ones there are.',
  reviewUnfit:
    'Only a 5-star review with words, left for everyone to see and not hidden from the website, is drawn into a post.',
  changedElsewhere: (who: string | null, when: string) =>
    `${who ?? 'Someone'} changed this design ${when}, in another window or on another computer. Reload the page to get that version, then make your change again.`,
  tooBig: `This design is too big to save: its drawing is over ${mb(DESIGN_LIMITS.docBytes)} KB. Remove some of the things on it, or split it into two designs.`,
  notYourPicture: (what: 'picture' | 'logo') =>
    what === 'logo'
      ? 'That logo isn’t this business’s. Add your logo from Brand kit, on the left of the editor.'
      : 'That picture isn’t one of this business’s. Add it from Pictures, on the left of the editor.',
  previewTooBig:
    'The small picture of this design is too big to keep. The design itself is saved: nothing to do.',
  /** A page drawn for the phone (./phone.ts). */
  drawBusy: 'A few designs are being drawn right now. Try again in a few seconds.',
  drawFailed:
    'This page couldn’t be drawn just now. Try again in a minute. If it keeps happening, open the design in Design Studio on a computer: one of its pictures may have been removed.',
  removeNotYours:
    'Only an owner or admin can remove a design. Ask one of them to remove it for you.',
  versionGone:
    'That earlier version isn’t kept anymore: a design keeps its newest ones. Open Earlier versions again and pick another.',
  /** A color or a size said for a product, with no product said. */
  mockupNoProduct: (products: readonly string[]) =>
    `A color or a size here is for a product, and none was said. Say which with onProduct: ${products.join(', ')}.`,
  mockupNotAColor: (said: string) =>
    `“${said}” isn’t a color here. Give six hex digits like #1f3a6e, or say brand for the brand color, white or black.`,
  keepPageGone: (page: number, pages: number) =>
    pages === 1
      ? `This design has one page, so there’s no page ${page} to keep. Keep page 1.`
      : `This design has ${pages} pages, so there’s no page ${page} to keep. Pick one from 1 to ${pages}.`,
  attachTemplate:
    'A template can’t go on a customer. Start a design from it first, then put that design on their page.',
  attachNotYours: (what: string) =>
    `You can’t add files to that ${what}. Ask an owner or admin of this business to put the design there.`,
  attachGone: (what: string) =>
    `That ${what} isn’t there anymore. It may have been deleted or archived. Pick another, and try again.`,
  attachManyNotYours: (what: string) =>
    `You can’t add files to ${what}. Ask an owner or admin of this business to put the design there, or download a copy for each instead.`,
  attachManyGone: (gone: number, of: number, what: string) =>
    `${gone} of those ${of} ${what} ${gone === 1 ? 'isn’t' : 'aren’t'} there anymore, or ${gone === 1 ? 'isn’t' : 'aren’t'} yours to see. Nothing was made. Pick them again, and try again.`,
  changeWontKeep:
    'That change would put something too far off the page, or make it too big or too small to keep. Give places and sizes in the page’s own units, inside the page, and try again.',
  sameSize: 'This design is that size already. Pick another size for the copy.',
  sameSizeHere: 'This design is that size already. Pick another size.',
  samePageSize: (page: number) => `Page ${page} is that size already. Pick another size.`,
  sizePageGone: (page: number, pages: number) =>
    pages === 1
      ? `This design has one page, so there’s no page ${page} to change. Leave the page out to change the design.`
      : `This design has ${pages} pages, so there’s no page ${page} to change. Pick one from 1 to ${pages}.`,
  copyWholeOnly:
    'A copy in another size is of the whole design. To change one page’s size, change the design itself (not a copy) and say which page.',
  makePictureGone: (page: number, of: number) =>
    `The picture${of > 1 ? ` for page ${page}` : ''} isn’t in Your pictures, or isn’t ready yet. Pick one that’s there (Settings → Workspace → Your pictures), or leave the picture out.`,
  aiNewOnly:
    'Design Studio’s AI makes new designs only: one someone on the team made is theirs to change. Make a new one (newDesign true, with a size).',
} as const;

/** A few words of a box, for a line that names it: “Spring special…”. */
const quoted = (text: string, most = 48): string => {
  const flat = text.trim().replace(/\s+/g, ' ');
  return `“${flat.length > most ? `${flat.slice(0, most - 1)}…` : flat}”`;
};

/**
 * A change to a drawing a step at a time (./steps.ts): what each step is said to do, on the card that waits for the
 * person's OK, and why one can't be done. A refusal names the step it's about, since a change holds several.
 */
export const DESIGN_STEP_WORDS = {
  /** " on page 2", on a design with more than one page. */
  onPage: (page: number, of: number) => (of > 1 ? ` on page ${page}` : ''),
  addWords: (style: 'heading' | 'subheading' | 'body', text: string) =>
    `Add ${style === 'heading' ? 'a heading' : style === 'subheading' ? 'a subheading' : 'words'}: ${quoted(text)}`,
  addLook: (look: string, text: string) => `Add words in the ${look} look: ${quoted(text)}`,
  addShape: (shape: ShapeStarter) => {
    const name = SHAPE_STARTER_NAMES[shape].toLowerCase();
    return `Add ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
  },
  addPicture: 'Add a picture',
  addLogo: 'Add the logo',
  addMoreLogo: (which: number) => `Add logo ${which} from the brand kit`,
  addIcon: (name: string) => `Add an icon: ${name}`,
  addGraphic: (name: string) => `Add a graphic: ${name}`,
  /** "Add a column chart of 4 numbers", "Add a progress ring: 72%". */
  addChart: (name: string, numbers: number, one: string | null) =>
    one === null
      ? `Add a ${name.toLowerCase()} of ${numbers} ${numbers === 1 ? 'number' : 'numbers'}`
      : `Add a ${name.toLowerCase()}: ${one}`,
  /** "Add a table: 4 rows of 3". */
  addTable: (rows: number, cols: number) =>
    `Add a table: ${rows} ${rows === 1 ? 'row' : 'rows'} of ${cols}`,
  addQr: (link: string) => `Add a QR code that opens ${quoted(link, 60)}`,
  addPhoto: (by: string) => `Add a free photo by ${by}`,
  /** "Add a circle frame", "Add an arrow frame with a picture in it". */
  addFrame: (name: string, filled: boolean) => {
    const said = name.toLowerCase();
    return `Add ${/^[aeiou]/.test(said) ? 'an' : 'a'} ${said}${filled ? ' with a picture in it' : ''}`;
  },
  /** "Add a photo grid: four", "Add a photo grid with 3 pictures in it: one big, two beside it". */
  addGrid: (name: string, pictures: number) =>
    `Add a photo grid${pictures ? ` with ${pictures} ${pictures === 1 ? 'picture' : 'pictures'} in it` : ''}: ${name.toLowerCase()}`,
  group: (n: number) => `Group ${n} things, so they’re picked and moved as one`,
  ungroup: (n: number) => `Take ${n} things out of their group`,
  /** "Change “Spring special”: its words and color". */
  change: (name: string, what: readonly string[]) =>
    `Change ${quoted(name, 36)}: ${what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : (what[0] ?? 'it')}`,
  newWords: (text: string) => `its words, to ${quoted(text)}`,
  copy: (name: string) => `Copy ${quoted(name, 36)}`,
  remove: (name: string) => `Remove ${quoted(name, 36)}`,
  addPage: 'Add a page',
  copyPage: (page: number) => `Copy page ${page}`,
  pageColor: (page: number, of: number) =>
    of > 1 ? `Change page ${page}’s color` : 'Change the page’s color',
  /** "Change page 2: how long it shows and how it gives way to the next page". */
  pageChange: (page: number, of: number, what: readonly string[]) =>
    `Change ${of > 1 ? `page ${page}` : 'the page'}: ${what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : (what[0] ?? 'it')}`,
  pageParts: {
    color: 'its color',
    seconds: 'how long it shows',
    turn: 'how it gives way to the next page',
    comeIn: 'how everything on it comes in',
  },
  movePage: (page: number, to: 'earlier' | 'later') => `Move page ${page} ${to}`,
  removePage: (page: number) => `Remove page ${page} and everything on it`,
  /** "Change the sound “Jingle.mp3”: how loud it is and where it starts". */
  changeSound: (name: string, what: readonly string[]) =>
    `Change the sound ${quoted(name, 36)}: ${what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : (what[0] ?? 'it')}`,
  soundParts: {
    volume: 'how loud it is',
    from: 'where it starts',
    to: 'where it stops',
    at: 'when in the design it starts',
    fade: 'whether it fades out at the end',
    fadeIn: 'how long it takes to fade in',
    fadeOut: 'how long it takes to fade out',
    again: 'whether it starts again when it runs out',
    beat: 'its beat',
  },
  removeSound: (name: string) => `Take the sound ${quoted(name, 36)} off the design`,
  /** What a change is called, for "Change “…”: its words and color". */
  parts: {
    place: 'where it sits',
    size: 'its size',
    turn: 'how far it’s turned',
    opacity: 'how see-through it is',
    lock: 'whether it’s locked',
    held: 'which ways it’s held',
    ratio: 'whether it keeps its shape',
    order: 'what it’s in front of',
    font: 'its font',
    type: 'how its words look',
    curve: 'how far its words curve',
    wave: 'how wavy its words are',
    color: 'its color',
    fill: 'its fill',
    outline: 'its outline',
    corners: 'its corners',
    picture: 'its picture',
    takeOut: 'its picture, taken out',
    chart: 'the kind of chart it is',
    numbers: 'its names and numbers',
    shows: 'what it shows',
    cells: 'its words',
    tableLook: 'how it looks',
    effect: 'its effect',
    threeD: 'its 3D',
    frame: 'the shape it’s cut to',
    crop: 'the part of it that shows',
    icon: 'which icon it is',
    graphic: 'which graphic it is',
    colors: 'its other colors',
    link: 'the link it opens',
    motion: 'how it moves',
    clip: 'the part of it that plays',
  },

  // A design read with a great deal on it.
  outlineWordsCut: 'This design has a lot on it, so long boxes of words are cut short here.',
  outlineCut: (n: number) =>
    `This design has a lot on it: ${n} more ${n === 1 ? 'thing isn’t' : 'things aren’t'} listed here, and long boxes of words are cut short.`,

  // Why a step can't be done. Each starts with which step, as the model counts them.
  step: (n: number, why: string) => `Step ${n}: ${why}`,
  noThing: (id: string) =>
    `Nothing on this design has the id “${id}”. Read the design again for the ids of what’s on it.`,
  thingNeeded: 'Say which thing, by its id. Read the design for the ids of what’s on it.',
  noPage: (page: number, of: number) =>
    of === 1
      ? `This design has one page, so there’s no page ${page}. Add a page first.`
      : `This design has ${of} pages, so there’s no page ${page}.`,
  pageNeeded: 'Say which page, counted from 1.',
  wordsNeeded: 'Say the words to put there.',
  pictureNeeded: 'Say which picture, by its id from Your pictures.',
  noPicture:
    'That picture isn’t in Your pictures, or isn’t ready yet. List the business’s pictures and pick one that’s there.',
  noLogo:
    'The brand kit has no logo yet. Someone adds one in Settings → Workspace → Brand kit, and then it can go on a design.',
  noMoreLogo: (which: number, have: number) =>
    have === 0
      ? `The brand kit has only its main logo, so there’s no logo ${which}. Someone adds more in Settings → Workspace → Brand kit → More logos; or leave logo out for the main one.`
      : `The brand kit has no logo ${which}: it has its main logo and ${have} more. Give a number from 1 to ${have + 1}, or add one in Settings → Workspace → Brand kit → More logos.`,
  notAColor: (said: string) =>
    `“${said}” isn’t a color here. Give six hex digits like #2d69d8, or say brand for the brand color, white or black.`,
  notAFont: (said: string, some: readonly string[]) =>
    `“${said}” isn’t one of the fonts here. Say brand for the brand font, or pick one like ${some.join(', ')}.`,
  nothingToChange: 'Say what to change about it: its words, its color, its size or where it sits.',
  threeDOff:
    'threeD: false makes it flat again, so there’s no depth, turn, tilt, side color or shadow to set with it. Leave threeD out to change its 3D, or leave the rest out to take it off.',
  threeDOrEffect:
    'Words in 3D show without an effect, so a step can’t ask for both. Say the effect, which makes them flat again, or the 3D, which takes their effect off.',
  notForWords: (what: string) =>
    `That’s a box of words, so it has no ${what}. Its words, font, size, color and place can change.`,
  notForShape: (what: string) =>
    `That’s a shape, so it has no ${what}. Its fill, outline, corners, size and place can change.`,
  notForPicture: (what: string) =>
    `That’s a picture, so it has no ${what}. Its size, corners and place can change, or it can be swapped for another picture.`,
  addClip: (name: string) => `Add the video clip ${name}`,
  clipNeeded:
    'Say which video clip: a free video brought in with design_bring_in_free_media (clip, exactly as it answered it), or the id of a thing on this design that holds one (clipOf). A clip of the person’s own is added by a person, under Videos in the editor.',
  clipTwoWays:
    'clip is a free video just brought in, and clipOf is a clip the design already holds. Say one of them, not both.',
  notBroughtIn: (name: string) =>
    `${name} isn’t among this business’s design files. Bring it in first with design_bring_in_free_media, then use what it answers exactly as it answers it.`,
  soundNeeded:
    'Say which song: a free one brought in with design_bring_in_free_media (sound, exactly as it answered it). A sound of the person’s own is added by a person in the editor: Music on the left, then Add a sound.',
  addSound: (name: string) => `Play ${name} under the design`,
  swapSound: (was: string, name: string) => `Play ${name} under the design, in place of ${was}`,
  noClip: (id: string) =>
    `Nothing on this design with the id “${id}” is a video clip. Read the design again: a clip says is: video. A free video is brought in with design_bring_in_free_media; a clip of the person’s own is added by a person, under Videos in the editor.`,
  clipOfFrame:
    'clip and clipOf put a clip in a frame, and this thing isn’t one. To put the clip on the page as a thing of its own, use add_clip.',
  notForClip: (what: string) =>
    `That’s a video clip, so it has no ${what}. The part of it that plays (clipFrom, clipTo), whether it starts again (clipAgain), its size, corners and place can change.`,
  clipSwapped:
    'A picture swapped in takes the video clip’s place, so there’s no clip left to cut. Leave out pictureId, or leave out clipFrom, clipTo and clipAgain.',
  clipFromPast: (long: string, from: string, latest: string) =>
    `The clip is ${long} long, so it can’t start ${from} in. Say a clipFrom of ${latest} or less.`,
  clipToOut: (long: string, from: string, soonest: string, said: 'clipTo' | 'clipFrom') =>
    said === 'clipTo'
      ? `The clip is ${long} long and starts ${from} in, so it can stop anywhere from ${soonest} in to its end. Say a clipTo between those, or 0 for its own end.`
      : `The clip stops before ${soonest} in, which is as soon as it could with a clipFrom of ${from}. Say a later clipTo too, or 0 for its own end.`,
  notForIcon: (what: string) =>
    `That’s an icon, so it has no ${what}. Its color, size and place can change, or it can be swapped for another icon.`,
  notForQr: (what: string) =>
    `That’s a QR code, so it has no ${what}. Its link, its colors, its size and its place can change.`,
  notForGraphic: (what: string) =>
    `That’s a graphic, so it has no ${what}. Its colors, size and place can change, or it can be swapped for another graphic.`,
  notForFrame: (what: string) =>
    `That’s an empty frame, so it has no ${what}. Put a picture in it with pictureId or photo, or change its shape, size and place.`,
  notForChart: (what: string) =>
    `That’s a chart, so it has no ${what}. Its names and numbers (data), its kind, colors, font, size and place can change.`,
  notForTable: (what: string) =>
    `That’s a table, so it has no ${what}. Its words (cells), how it looks (table, header, side, stripes, lines, aligns), its colors, font, size and place can change.`,
  tableCellsNeeded:
    'Say the table’s words: cells, a list of rows, each a list of its cells. Use the person’s own prices, hours and dates.',
  tableUneven: (first: number, row: number, has: number) =>
    `Every row of a table has the same number of cells. The first has ${first}, and row ${row} has ${has}. Use "" for an empty cell.`,
  tableAlignsMany: (cols: number, said: number) =>
    `This table has ${cols} ${cols === 1 ? 'column' : 'columns'}, and aligns names ${said}. Say one for each column, or fewer.`,
  chartNeeded: (kinds: readonly string[]) => `Say which kind of chart: ${kinds.join(', ')}.`,
  chartDataNeeded:
    'Say the chart’s names and numbers: data, with a label and a value for each. A chart is never added with made-up numbers.',
  chartOneNumber: (name: string) =>
    `A ${name.toLowerCase()} shows one number. Give data one label and value, and say what it’s out of with of.`,
  chartOfNotHere: (name: string) =>
    `A ${name.toLowerCase()} has nothing its numbers are out of. of is for a progress bar, a progress ring or progress dots.`,
  chartDotsOf: (most: number) =>
    `Progress dots count out of a whole number up to ${most}: one dot for each. Use a progress bar or ring for a bigger number.`,
  frameNotLine:
    'A frame can’t be a line: it has to hold a picture. Pick a box, a circle or a drawn shape like a star or a heart.',
  frameEmpty: 'That frame is empty already. To take the frame itself off the page, remove it.',
  notAFrame:
    'That isn’t a frame with a picture in it, so there’s nothing to take out. To take a thing off the page, remove it.',
  frameCrop:
    'A picture in a frame shows as much of itself as fits the frame. Say whole to show it from its middle again, or change the frame’s width and height to change its shape.',
  gridNeeded: (keys: readonly string[]) => `Say which photo grid, by its key: ${keys.join(', ')}.`,
  gridTooMany: (name: string, frames: number, pictures: number) =>
    `“${name}” has ${frames} frames, and that’s ${pictures} pictures. Give ${frames} or fewer, or pick a grid with more frames.`,
  graphicNeeded: 'Say which graphic: its key, or what it shows, like ribbon, seal or wavy line.',
  noGraphic: (said: string, some: readonly string[]) =>
    `No graphic here shows “${said}”. Try one like ${some.join(', ')}.`,
  graphicColors: (name: string, has: number) =>
    has === 1
      ? `${name} is drawn in one color, so it has no second or third. Set its color.`
      : `${name} is drawn in two colors, so it has no third. Set its color or its second color.`,
  iconNeeded: 'Say which icon: what it shows, like phone, check or star.',
  noIcon: (said: string, some: readonly string[]) =>
    `No icon here shows “${said}”. Try one like ${some.join(', ')}.`,
  linkNeeded: 'Say the link the QR code opens, like the business’s booking page.',
  photoNeeded:
    'Say which photo: one that the free photo search found, exactly as it answered it. Search for one first.',
  thingsNeeded: 'Say which things, by their ids: two or more on the same page.',
  cantGroup:
    'Those can’t be made a group. Pick two or more things on the same page that aren’t one group already.',
  notGrouped: 'None of those is in a group.',
  curveOrWave:
    'Words curve or they’re wavy, never both. Say how far they curve, or how wavy they are, not the two together.',
  notWavy: 'Those words aren’t wavy yet. Say how wavy to make them as well as how many waves.',
  pageChangeNeeded:
    'Say what to change about the page: its color (background), how long it shows (seconds), how it gives way to the next page (turn), or how everything on it comes in (comeIn).',
  lastPageTurn: (page: number) =>
    `Page ${page} is the last page, so there’s no page after it to give way to. Say turn on the page before it.`,
  pageEmpty: (page: number, of: number) =>
    `${of > 1 ? `Page ${page} has` : 'The page has'} nothing on it to come in. Add something first.`,
  startNeedsIn:
    'startAt is when a thing starts coming in, and this one doesn’t come in any way. Say comeIn too.',
  paceNeedsMotion:
    'pace is how fast a thing’s motion is, and this one doesn’t move. Say comeIn, whileShown or goOut too.',
  inForNeedsIn:
    'comeInFor is how long a thing takes to come in, and this one doesn’t come in any way. Say comeIn too.',
  outNeedsOut: (said: 'goOutAt' | 'goOutFor') =>
    `${said} is ${said === 'goOutAt' ? 'when a thing starts going out' : 'how long a thing takes to go out'}, and this one doesn’t go out any way. Say goOut too.`,
  rampNeedsWay:
    'ramp is how a thing’s speed changes as it comes in or goes out, and this one does neither. Say comeIn or goOut too.',
  noSound:
    'This design has no sound. A free song can go under it: find one with design_search_music, bring it in with design_bring_in_free_media, then add_sound. A sound of the person’s own is added by a person in the editor: Music on the left, then Add a sound.',
  soundChangeNeeded:
    'Say what to change about the sound: how loud it is (volume), when in the design it starts (soundAt), where in it it starts and stops (soundFrom, soundTo), how long it fades in and out (fadeInSeconds, fadeOutSeconds), whether it starts again when it runs out (playAgain), or its beat (bpm, firstBeat).',
  bpmOut: (least: number, most: number) =>
    `A sound’s beat is from ${least} to ${most} beats a minute. Say a bpm between those, or 0 to take the beat off.`,
  beatAlreadyOff: 'This sound has no beat marked, so there’s nothing to take off.',
  firstBeatNoBeat:
    'This sound has no beat marked, so there’s no first beat to place. Say its bpm in the same step: ask the person how many beats a minute it has, or they can press Find the beat under Motion → Sound in the editor.',
  firstBeatOff:
    'A bpm of 0 takes the beat off, so there’s no first beat to place. Leave firstBeat out, or say a bpm from 40 to 240.',
  firstBeatPast: (long: string, first: string) =>
    `The sound is ${long} long, so its first beat can’t be ${first} in. Say a firstBeat inside the sound.`,
  fadeTwoWays:
    'fadeOut and fadeOutSeconds say two different things about the fade out. Say one: fadeOutSeconds for how long, or 0 for none.',
  soundToOut: (long: string, from: string, soonest: string, said: 'soundTo' | 'soundFrom') =>
    said === 'soundTo'
      ? `The sound is ${long} long and starts ${from} in, so it can stop anywhere from ${soonest} in to its end. Say a soundTo between those, or 0 for its own end.`
      : `The sound stops before ${soonest} in, which is as soon as it could with a soundFrom of ${from}. Say a later soundTo too, or 0 for its own end.`,
  soundFromPast: (long: string, from: string, latest: string) =>
    `The sound is ${long} long, so it can’t start ${from} in. Say a soundFrom of ${latest} or less.`,
  toNeeded: 'Say which way to move the page: earlier or later.',
  cantMove: (page: number, to: 'earlier' | 'later') =>
    `Page ${page} is already the ${to === 'earlier' ? 'first' : 'last'}, so it can’t move ${to}.`,
  lastPage: 'A design keeps at least one page. To start over, remove what’s on it instead.',
  pagesFull: (most: number) => `A design holds up to ${most} pages. Remove one to add another.`,
  pageFull: (most: number) => `A page holds up to ${most} things. Remove some to add more.`,
} as const;

/** Search everything's words for a design (ops/search.ts). */
export const DESIGN_SEARCH_WORDS = {
  /** Why a design was found, when its name didn't find it. */
  onIt: 'Words on it',
  template: 'Template',
} as const;

/** What each kind of thing a design can go on is called in a sentence. */
export const DESIGN_ON_WORDS = {
  person: 'customer',
  company: 'company',
  lead: 'lead',
  custom_record: 'record',
} as const;

/** The same, for several of them. */
export const DESIGN_ON_MANY_WORDS = {
  person: 'customers',
  company: 'companies',
  lead: 'leads',
  custom_record: 'records',
} as const;

/** How long ago something changed, for the Designs page and a refusal: "just now", "5 minutes ago", "on Nov 24". */
export function agoWords(then: Date, now: Date, timeZone: string): string {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes === 1 ? 'a minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  const day = (d: Date) => localDayOf(d.getTime(), timeZone);
  const yesterday = new Date(now.getTime() - 24 * 3_600_000);
  if (day(then) === day(yesterday)) return 'yesterday';
  return `on ${fmtMonthDay(day(then), Number(day(now).slice(0, 4)))}`;
}
