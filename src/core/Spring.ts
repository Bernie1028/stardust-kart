/** 受衝擊後擺動並回到 0 的彈簧。以解析解推進，結果與畫面更新率無關。 */
export class Spring {
  value = 0;
  private velocity = 0;
  private readonly damped: number;
  /** 靜止時受到單位速度所能到達的最大位移。 */
  private readonly reach: number;

  /** frequency 為自然角頻率；damping 小於 1，越小擺動越久。 */
  constructor(private readonly frequency: number, private readonly damping: number) {
    const root = Math.sqrt(1 - damping * damping);
    this.damped = frequency * root;
    this.reach = Math.exp((-damping / root) * Math.acos(damping)) / frequency;
  }

  /** 施加衝擊；靜止時最遠會擺到 peak。取代原有速度，連續衝擊不會越擺越大。 */
  kick(peak: number): void {
    this.velocity = peak / this.reach;
  }

  step(dt: number): void {
    const { value, velocity, damped } = this;
    const decay = this.damping * this.frequency;
    const fade = Math.exp(-decay * dt);
    const cos = Math.cos(damped * dt);
    const sin = Math.sin(damped * dt) / damped;
    this.value = fade * (value * cos + (velocity + decay * value) * sin);
    this.velocity = fade * (velocity * cos - (this.frequency ** 2 * value + decay * velocity) * sin);
  }

  reset(): void {
    this.value = 0;
    this.velocity = 0;
  }
}
