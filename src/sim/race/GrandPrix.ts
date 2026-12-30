import type { CharacterDef, DifficultyId } from '../../data/types';
import type { RaceResult } from './RaceWorld';

export interface GpStanding {
  readonly character: CharacterDef;
  readonly points: number;
  /** 上一場獲得的分數。 */
  readonly gained: number;
  readonly isPlayer: boolean;
}

/** 目前版本的賽程、車手名單與積分表。 */
export interface GpRules {
  readonly trackIds: readonly string[];
  readonly field: readonly CharacterDef[];
  readonly pointTable: readonly number[];
}

/** 可轉成 JSON 的中途進度。 */
export interface GpSnapshot {
  readonly difficulty: DifficultyId;
  readonly trackIds: readonly string[];
  /** 已完成的場數。 */
  readonly raceIndex: number;
  readonly playerId: string;
  /** 依名次排列。 */
  readonly standings: readonly { readonly character: string; readonly points: number; readonly gained: number }[];
}

/** 大獎賽積分。每次結算回傳新物件，不修改舊狀態。 */
export class GrandPrix {
  private constructor(
    readonly difficulty: DifficultyId,
    readonly trackIds: readonly string[],
    readonly raceIndex: number,
    readonly standings: readonly GpStanding[],
    private readonly pointTable: readonly number[],
  ) {}

  static start({ trackIds, field, pointTable, playerId, difficulty }: GpRules & { readonly playerId: string; readonly difficulty: DifficultyId }): GrandPrix {
    const standings = field.map((character) => ({ character, points: 0, gained: 0, isPlayer: character.id === playerId }));
    return new GrandPrix(difficulty, trackIds, 0, standings, pointTable);
  }

  /** 接續中途進度；賽程或車手名單已改版而無法接續時回傳 null。 */
  static restore(saved: GpSnapshot, { trackIds, field, pointTable }: GpRules): GrandPrix | null {
    const sameTracks = saved.trackIds.length === trackIds.length && saved.trackIds.every((id, i) => id === trackIds[i]);
    const inProgress = saved.raceIndex > 0 && saved.raceIndex < trackIds.length;
    if (!sameTracks || !inProgress) return null;
    const standings = saved.standings.flatMap(({ character: id, points, gained }) => {
      const character = field.find((c) => c.id === id);
      return character ? [{ character, points, gained, isPlayer: id === saved.playerId }] : [];
    });
    const complete = standings.length === field.length && new Set(standings.map((s) => s.character.id)).size === field.length;
    if (!complete || !standings.some((s) => s.isPlayer)) return null;
    return new GrandPrix(saved.difficulty, trackIds, saved.raceIndex, standings, pointTable);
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

  get player(): CharacterDef {
    return this.standings[this.playerRank - 1].character;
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
    return new GrandPrix(this.difficulty, this.trackIds, this.raceIndex + 1, standings, this.pointTable);
  }

  snapshot(): GpSnapshot {
    return {
      difficulty: this.difficulty, trackIds: this.trackIds, raceIndex: this.raceIndex, playerId: this.player.id,
      standings: this.standings.map(({ character, points, gained }) => ({ character: character.id, points, gained })),
    };
  }
}
