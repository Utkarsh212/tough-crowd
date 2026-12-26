'use strict';
// Everything Gus says. Written for this game; no AI service is used while playing.
// flop: what he says when that joke gets no reaction. Often the funnier half.

const STYLES = {
  wordplay: 'wordplay',
  everyday: 'everyday life',
  silly: 'silly stories',
  self: 'jokes about Gus himself',
};

const JOKES = [
  { style: 'wordplay', setup: 'My wifi and I went to couples therapy.', punch: 'The therapist said we have connection issues. Then she froze.', flop: 'She froze. A bit like you now. Hello? Is this live?' },
  { style: 'wordplay', setup: 'I entered a whispering competition.', punch: 'I think I won. Nobody said anything.', flop: 'You would be very good at it. You are winning right now.' },
  { style: 'wordplay', setup: 'I went to see a mind reader.', punch: 'She looked at me, and gave me a refund.', flop: 'Can you read my mind right now? It\'s just screaming.' },
  { style: 'wordplay', setup: 'I was born with a photographic memory.', punch: 'Sadly, I blinked.', flop: 'I\'ve already forgotten that joke. I suggest you do the same.' },
  { style: 'wordplay', setup: 'I bought a book called How To Finish Things.', punch: 'I\'m on page two.', flop: 'I\'m told the ending is great. Unlike that one.' },
  { style: 'wordplay', setup: 'I work in an escape room.', punch: 'I\'ve been trying to leave for three years.', flop: 'The door is behind you, by the way. Please don\'t use it.' },

  { style: 'everyday', setup: 'The website said my password was too weak.', punch: 'So I showed it my arms. It said, yeah, that makes sense.', flop: 'That\'s my best joke, and it\'s also my password. Now I have to change both.' },
  { style: 'everyday', setup: 'The waiter said, enjoy your meal. I said, you too.', punch: 'So he sat down and ate half my pasta.', flop: 'He didn\'t laugh either. He asked for more cheese.' },
  { style: 'everyday', setup: 'I pay for a gym every month, and I never go.', punch: 'At this point, it\'s a charity.', flop: 'They sent me a thank-you card. I pulled a muscle opening it.' },
  { style: 'everyday', setup: 'My phone says my screen time is down eleven percent.', punch: 'I dropped it in the sink.', flop: 'It\'s in a bowl of rice now. It\'s having a better night than me.' },
  { style: 'everyday', setup: 'I clicked, remind me tomorrow, on a software update. Four years ago.', punch: 'My laptop now calls me by my full name.', flop: 'It\'s asking again right now. I can\'t even make a laptop happy.' },
  { style: 'everyday', setup: 'I own one pan and eleven lids.', punch: 'They\'ve never met.', flop: 'That was all my kitchen material. I had an hour planned.' },

  { style: 'silly', setup: 'I taught my goldfish to play chess.', punch: 'He\'s terrible. He keeps forgetting he\'s winning.', flop: 'He loves that joke. He\'s loved it forty times today.' },
  { style: 'silly', setup: 'A pigeon has been following me all week.', punch: 'Today, he handed me a performance review.', flop: 'He\'s at the back. Oh no. He\'s writing something down.' },
  { style: 'silly', setup: 'My toaster believes in me.', punch: 'Every morning, it jumps up when it sees me.', flop: 'Which is more than I\'m getting here, if I\'m honest.' },
  { style: 'silly', setup: 'I adopted a retired police dog.', punch: 'He ate my sandwich, and then he investigated it.', flop: 'He suspects me. He has a board, with string.' },
  { style: 'silly', setup: 'I hired a snail as my taxi driver.', punch: 'Lovely guy. We\'re nearly at my tenth birthday party.', flop: 'He\'s outside with the engine running. You can\'t tell.' },
  { style: 'silly', setup: 'Two penguins came to my job interview.', punch: 'They got the job. They already had the suit.', flop: 'One of them is my boss now. The meetings are freezing.' },

  { style: 'self', setup: 'I got a standing ovation last week.', punch: 'It was a bus. There were no seats.', flop: 'Someone did throw me a coin. It was my own change.' },
  { style: 'self', setup: 'I practise my act in front of a mirror.', punch: 'Yesterday, he walked out.', flop: 'And he was the talented one.' },
  { style: 'self', setup: 'My mum laughed all the way through my first show.', punch: 'She was in the car, listening to someone else.', flop: 'I invited her tonight. She said she\'d rather imagine it.' },
  { style: 'self', setup: 'My coach told me, imagine the room is empty.', punch: 'Thank you so much for helping with that.', flop: 'I\'m imagining it so well, I can hear the chairs.' },
  { style: 'self', setup: 'I sold out this whole year.', punch: 'My sofa. My bike. My good shoes.', flop: 'These are my dad\'s shoes. He\'s waiting in the car. Barefoot.' },
  { style: 'self', setup: 'A newspaper described my last show in one word.', punch: 'Tuesday.', flop: 'They spelled it wrong, too.' },
];

const LINES = {
  relax: ['Hello! Is this on? Okay. Before I start, relax your face and look at me. Just a normal, resting face.'],
  smile: ['Good. That is a very normal face. Now, for the sound check, give me a big smile, and hold it.'],
  ready: ['Beautiful. Remember how to do that. You\'ll need it. I\'ll need it.'],
  notMeasured: ['I couldn\'t quite read that, but I\'m a professional. We go on.'],
  opening: ['Good evening! I\'m Gus. I\'ll be your comedian, and you\'ll be my entire audience. No pressure. On you. I have all of it.'],

  laugh: [
    'Yes! That was a real laugh! That was you! Did you hear you?',
    'Oh, that felt good. I\'d like to live in that moment. The rent is probably cheaper.',
    'I\'m calling my mum. No. Later. More jokes. Go, go, go.',
    'Somebody write that one down! I did. It\'s on my hand. It\'s also on my shirt.',
    'That\'s it. That\'s the sound I left accounting for.',
    'You laughed! Out loud! With your own face!',
    'Careful. If you keep doing that, I\'ll start believing in myself.',
    'Did that work? That worked! I\'ve got no plan for when it works!',
  ],
  grin: [
    'Is that a smile? I\'ll take it. I\'ll frame it.',
    'The corners moved. I saw the corners move!',
    'A small smile. In some countries, that\'s a medium laugh.',
    'You\'re smiling. Is it the joke, or is there something on my face?',
    'That smile just saved my evening. Please don\'t put it away.',
    'I\'ll be honest. I\'ve built whole careers on less than that smile.',
    'Good. Good. Now the same thing, but with noise.',
  ],
  // The first silence gets the joke's own flop line, then these, then a meltdown.
  panic: [
    'Nothing. Okay. That\'s fine. I\'m fine. This is my fine voice.',
    'Wow. Tough crowd. And it\'s just you.',
    'I\'ve had louder reactions from furniture.',
    'I practised that one on my plant. It died. I should have listened.',
    'If you\'re laughing on the inside, could you do it closer to the outside?',
    'Is your face still loading? I can wait. I have nowhere to be. Ever.',
    'One more silence, and this legally becomes a lecture.',
    'I can see you thinking. Please don\'t think. It doesn\'t help me.',
    'Even my microphone looked away.',
    'I\'d like to apologise. To you, to the joke, and to whoever built this stage.',
    'My heart is doing a drum solo, and nobody asked for it.',
    'That got a big laugh yesterday. From me. Alone.',
  ],
  meltdown: [
    ['I\'m going to drink some water now. Slowly. So we both have something to do.', 'That was the best part of the show, wasn\'t it? The water.'],
    ['Let me just check my notes.', 'They say, be funny. That\'s it. That\'s all I wrote.'],
    ['I\'m sweating in places I didn\'t even bring.', 'My left knee is shaking. My right knee has resigned.'],
    ['I\'m going to call my mum.', 'Straight to voicemail. She can feel it from there.'],
    ['New plan. I count to three, and you laugh.', 'One. Two. I don\'t know what comes next. I\'ve never got this far.'],
    ['Blink if you\'re enjoying this.', 'You blinked! That\'s going on the poster.'],
    ['It\'s fine. There\'s an exit behind this curtain.', 'It\'s a wall. I checked. During the last joke. Twice.'],
    ['Do you ever feel like everyone is staring at you?', 'Because you are. All of you. And there\'s only one of you.'],
  ],
  // Laughing at the panic instead of the joke.
  late: [
    'Oh, that\'s what you laugh at? Fine. I\'ll take it.',
    'So this is the show? Me, falling apart? I\'ve rehearsed that my whole life.',
    'That wasn\'t even the joke! That was just my life!',
    'You\'re laughing at the wrong part. Please continue.',
    'I spent a month on the joke, and you like the sweating.',
  ],

  away: [
    'Hello? The show is this way. Follow my voice.',
    'Is there another comedian over there? Is he good? Don\'t tell me.',
    'Please don\'t look at the wall. It\'s funnier than me, and it knows.',
    'I can do the show over there, if you like. I\'ll bring the microphone.',
    'Oh, checking the exits. I do that too.',
  ],
  back: ['There you are. Where was I? Right.', 'You looked back. I win. Okay, again.', 'Eye contact! Terrifying. Thank you.', 'And you\'re back. Nobody panic. I\'ll do that.'],
  gone: [
    'Wait. Where did you go? You were half my audience! You were all of it!',
    'Okay. Performing for a chair. It\'s got the same face you had.',
    'Please come back. I have so many more. Some of them are good.',
  ],
  returned: ['You came back! Nobody ever comes back!', 'You\'re back! Act natural. The chair and I were just talking.'],
  leftForGood: ['Right. Well. Goodnight, chair. You\'ve been wonderful.'],
  paused: ['Hold on. The picture froze. Don\'t move. Or do. I can\'t tell.', 'One second. I\'ve lost my view of you. Technology is also a tough crowd.'],
  resumed: ['And we\'re back. Where was I? Right.'],
  early: ['Wait, I haven\'t said the funny part yet! But thank you!'],

  favourite: {
    wordplay: 'You like the clever ones! Good. I have six. In my whole life.',
    everyday: 'So you like the everyday stuff. Great, because nothing exciting happens to me.',
    silly: 'You like the silly ones! Finally. My people.',
    self: 'You like it when I suffer. Good news. I have loads.',
    panic: 'I see what\'s happening. You don\'t want jokes. You want to watch a man come apart. Buckle up.',
  },
  drop: {
    wordplay: 'No more wordplay. Understood. New topic. Any topic.',
    everyday: 'Fine. Real life isn\'t funny. I\'ve been saying that for years.',
    silly: 'Too silly. Noted. I\'ll be serious. Seriously funny. Sorry.',
    self: 'Okay. I\'ll stop talking about myself. I also find me difficult.',
  },

  closing: {
    high: ['That\'s my time! You were the best crowd I\'ve ever had. You were also the smallest. Goodnight!'],
    mid: ['That\'s my time! You smiled, I survived, nobody got hurt. Goodnight!'],
    low: ['And that\'s my time. Thank you for staying. Legally, I think that makes you a fan. Goodnight.'],
    panic: ['That\'s my time! You didn\'t laugh at the jokes, you laughed at me. And honestly? Best night of my life. Goodnight!'],
  },
};

module.exports = { STYLES, JOKES, LINES };
