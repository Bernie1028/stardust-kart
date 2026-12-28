import type { Song, SongId } from './types';

/** 原創配樂。每首歌只有樂譜資料，演奏方式由 Sequencer 決定。 */
export const SONGS: Readonly<Record<SongId, Song>> = {
  /** 選單：慵懶的電鋼琴搖擺。 */
  menu: {
    bpm: 112, swing: 0.24, lead: 'epiano', harmony: false,
    bass: '1..1..5.1..8.5..', comp: { pattern: '..x...x...x...x.', voice: 'pluck' }, arp: '',
    drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.oo' },
    sections: {
      a: {
        chords: 'Cmaj7 Am7 Dm7 G7 Em7 A7 Dm7 G7',
        lead: 'E5:3 G5:3 B5:2 A5:2 G5:2 E5:4 | C6:3 A5:3 G5:2 E5:4 .:4 | F5:3 A5:3 C6:2 D6:2 C6:2 A5:4 | B5:4 G5:4 D5:4 F5:4 | G5:3 B5:3 D6:2 E6:4 B5:4 | C#6:4 A5:4 E5:4 G5:4 | F5:2 A5:2 C6:4 E6:2 D6:2 A5:4 | G5:4 B5:4 D6:4 .:4',
      },
      b: {
        chords: 'Fmaj7 G7 Em7 Am7 Fmaj7 G7 Cmaj7 G7',
        lead: 'A5:6 C6:2 E6:4 C6:4 | B5:6 D6:2 G5:4 .:4 | G5:6 B5:2 D6:4 B5:4 | C6:4 A5:4 E5:4 .:4 | A5:3 C6:3 E6:2 F6:4 E6:4 | D6:4 B5:4 G5:4 B5:4 | C6:6 B5:2 G5:4 E5:4 | D5:4 F5:4 G5:4 .:4',
      },
    },
    order: ['-a', 'a', 'b', 'a', '-b'],
  },
  /** 珊瑚海灣：熱帶 ska，反拍切分加木琴主旋律。 */
  coral: {
    bpm: 152, swing: 0, lead: 'marimba', harmony: true,
    bass: '1...5...1.8.5.3.', comp: { pattern: '..x...x...x...x.', voice: 'stab' }, arp: '',
    drums: { kick: 'x.....x.x.....x.', snare: '....x.......x..o', hat: 'o.x.o.x.o.x.o.x.' },
    sections: {
      a: {
        chords: 'D A Bm G D A G A',
        lead: 'F#5:3 A5:3 D6:2 A5:2 F#5:2 D5:2 E5:2 | E5:3 A5:3 C#6:2 A5:4 .:4 | F#5:3 B5:3 D6:2 C#6:2 B5:2 F#5:4 | G5:2 B5:2 D6:2 B5:2 A5:4 G5:4 | F#5:3 A5:3 D6:2 A5:2 F#5:2 A5:4 | E6:3 C#6:3 A5:2 E5:4 A5:4 | B5:3 A5:3 G5:2 D5:2 G5:2 B5:4 | A5:2 B5:2 C#6:2 E6:2 D6:2 C#6:2 A5:4',
      },
      b: {
        chords: 'G A F#m Bm Em A D A',
        lead: 'D6:6 B5:2 G5:4 B5:4 | C#6:6 A5:2 E5:4 A5:4 | A5:4 C#6:4 F#5:4 A5:4 | B5:6 F#5:2 D5:4 F#5:4 | G5:2 B5:2 E6:4 D6:2 B5:2 G5:4 | E5:2 A5:2 C#6:4 B5:2 A5:2 E5:4 | F#5:2 A5:2 D6:4 C#6:2 D6:2 A5:4 | E6:4 C#6:4 A5:4 E5:4',
      },
    },
    order: ['a', 'a', 'b', '-a', 'b', 'a'],
  },
  /** 餘燼峽谷：西部馬蹄節奏與銅管主題。 */
  canyon: {
    bpm: 146, swing: 0, lead: 'brass', harmony: true,
    bass: '1.111.111.115.55', comp: { pattern: 'x.xxx.xxx.xxx.xx', voice: 'pluck' }, arp: '',
    drums: { kick: 'x..xx..xx..xx.x.', snare: '....x.......x...', hat: 'x.oox.oox.oox.oo' },
    sections: {
      a: {
        chords: 'Em Em C D Em G Am B',
        lead: 'E5:2 .:1 E5:1 G5:2 A5:2 B5:6 .:2 | B5:2 A5:2 G5:2 E5:2 D5:2 E5:6 | G5:2 .:1 G5:1 C6:2 B5:2 G5:6 E5:2 | F#5:2 A5:2 D6:4 C6:2 B5:2 A5:4 | E5:2 .:1 E5:1 G5:2 A5:2 B5:4 E6:4 | D6:4 B5:4 G5:4 B5:4 | C6:4 A5:4 E5:4 A5:4 | B5:4 D#6:4 F#6:4 D#6:4',
      },
      b: {
        chords: 'C D Em Em C D B B',
        lead: 'E6:6 D6:2 C6:4 G5:4 | D6:6 C6:2 A5:4 F#5:4 | B5:8 G5:4 B5:4 | E6:4 D6:2 B5:2 G5:4 E5:4 | C6:4 E6:4 G5:4 C6:4 | A5:4 D6:4 F#6:8 | D#6:6 C#6:2 B5:4 F#5:4 | B5:2 C#6:2 D#6:2 F#6:2 B5:8',
      },
    },
    order: ['a', 'b', 'a', '-b', 'b', '-a'],
  },
  /** 極光雪峰：清冷鐘聲與長音鋪底，鼓組為半速。 */
  aurora: {
    bpm: 164, swing: 0, lead: 'bell', harmony: false,
    bass: '1.......5...1...', comp: { pattern: 'x...............', voice: 'pad' }, arp: '0.1.2.3.2.1.2.1.',
    drums: { kick: 'x.........x.....', snare: '........x.......', hat: 'x.o.o.x.o.o.x.o.' },
    sections: {
      a: {
        chords: 'Bm G D A Bm G Em F#',
        lead: 'B5:4 F#5:4 D6:6 C#6:2 | B5:8 G5:4 D5:4 | A5:4 F#5:4 D6:6 E6:2 | C#6:8 A5:4 E5:4 | F#6:4 D6:4 B5:6 C#6:2 | D6:8 B5:4 G5:4 | E6:4 G5:4 B5:4 E6:4 | C#6:4 A#5:4 F#5:8',
      },
      b: {
        chords: 'G A Bm D G A F# F#',
        lead: 'D6:6 E6:2 D6:4 B5:4 | C#6:6 D6:2 C#6:4 A5:4 | D6:4 B5:4 F#6:8 | F#6:4 E6:4 D6:4 A5:4 | B5:4 D6:4 G6:6 F#6:2 | E6:4 C#6:4 A5:8 | A#5:4 C#6:4 F#6:8 | E6:4 C#6:4 A#5:4 F#5:4',
      },
    },
    order: ['a', 'b', 'a', 'b', '-a'],
  },
  /** 霓虹天際：八度貝斯與合成器主旋律的 synthwave。 */
  neon: {
    bpm: 144, swing: 0, lead: 'saw', harmony: true,
    bass: '1.8.1.8.1.8.1.8.', comp: { pattern: 'x...............', voice: 'pad' }, arp: '0123210123212321',
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...xo' },
    sections: {
      a: {
        chords: 'Fm Db Ab Eb Fm Db Bbm C',
        lead: 'F5:3 Ab5:3 C6:4 Bb5:2 Ab5:4 | Db6:3 C6:3 Ab5:4 F5:6 | Eb5:3 Ab5:3 C6:4 Eb6:2 C6:4 | Bb5:3 G5:3 Eb5:4 G5:2 Bb5:4 | C6:3 F6:3 Eb6:4 C6:2 Ab5:4 | Db6:3 F6:3 Eb6:2 Db6:4 Ab5:4 | Bb5:4 Db6:4 F6:4 Db6:4 | C6:4 E6:4 G6:4 E6:4',
      },
      b: {
        chords: 'Db Eb Fm Ab Db Eb C C',
        lead: 'F6:6 Eb6:2 Db6:4 Ab5:4 | Eb6:6 Db6:2 Bb5:4 G5:4 | C6:4 F5:4 Ab5:4 C6:4 | Eb6:8 C6:4 Ab5:4 | Db6:2 Eb6:2 F6:4 Ab6:8 | G6:6 F6:2 Eb6:4 Bb5:4 | E6:8 C6:4 G5:4 | C6:2 E6:2 G6:2 E6:2 C6:8',
      },
    },
    order: ['-a', 'a', 'b', 'a', '-b', 'b'],
  },
  /** 結算：輕快的慶祝。 */
  results: {
    bpm: 126, swing: 0.12, lead: 'marimba', harmony: false,
    bass: '1...5...1...5.3.', comp: { pattern: '..x...x...x...x.', voice: 'stab' }, arp: '',
    drums: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' },
    sections: {
      a: {
        chords: 'G C D G Em C Am D',
        lead: 'D5:2 G5:2 B5:4 D6:4 B5:4 | E6:4 C6:4 G5:4 E5:4 | D5:2 F#5:2 A5:4 D6:4 A5:4 | B5:6 A5:2 G5:8 | E5:2 G5:2 B5:4 E6:4 B5:4 | C6:4 E6:4 G5:8 | A5:4 C6:4 E6:4 C6:4 | D6:4 F#5:4 A5:8',
      },
    },
    order: ['a', '-a'],
  },
};
