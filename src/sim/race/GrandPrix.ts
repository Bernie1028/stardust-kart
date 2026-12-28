import type { CharacterDef } from '../../data/types';
import type { RaceResult } from './RaceWorld';

export interface GpStanding {
  readonly character: CharacterDef;
  readonly points: number;
  /** 上一場獲得的分數。 */
  readonly gained: number;
  readonly isPlayer: boolean;
}

/** 大獎賽積分。每次結算回傳新物件，不修改舊狀態。 */
export class GrandPrix {
  private constructor(
    readonly trackIds: readonly string[],
    readonly raceIndex: number,
    readonly standings: readonly GpStanding[],
    private readonly pointTable: readonly number[],
  ) {}

  static start(trackIds: readonly string[], field: readonly CharacterDef[], playerId: string, pointTable: readonly number[]): GrandPrix {
    const standings = field.map((character) => ({ character, points: 0, gained: 0, isPlayer: character.id === playerId }));
    return new GrandPrix(trackIds, 0, standings, pointTable);
  }

  get currentTrack(): string {
    return this.trackIds[Math.min(this.raceIndex, this.trackIds.length - 1)];
  }

  get isOver(): boolean {
    return this.raceIndex >= this.trackIds.length;
  }

  get playerRank(): number {
    return this.standings.findIndex((s) => s.isPlayer) + 1;
  }

  /** 計入一場成績。 */
  record(results: readonly RaceResult[]): GrandPrix {
    const standings = this.standings
      .map((entry) => {
        const result = results.find((r) => r.character.id === entry.character.id);
        const gained = result ? this.pointTable[result.rank - 1] ?? 0 : 0;
        return { ...entry, gained, points: entry.points + gained };
      })
      .sort((a, b) => b.points - a.points || b.gained - a.gained);
    return new GrandPrix(this.trackIds, this.raceIndex + 1, standings, this.pointTable);
  }
}
