type Handler<E> = (event: E) => void;

/** 以 `type` 欄位區分的型別安全事件匯流排，用來讓模擬層與渲染 / 音訊 / UI 解耦。 */
export class EventBus<E extends { type: string }> {
  private readonly handlers = new Map<string, Set<Handler<E>>>();

  /** 訂閱事件，回傳取消訂閱函式。 */
  on<T extends E['type']>(type: T, handler: Handler<Extract<E, { type: T }>>): () => void {
    const set = this.handlers.get(type) ?? new Set<Handler<E>>();
    this.handlers.set(type, set);
    set.add(handler as Handler<E>);
    return () => set.delete(handler as Handler<E>);
  }

  emit(event: E): void {
    this.handlers.get(event.type)?.forEach((handler) => handler(event));
  }

  clear(): void {
    this.handlers.clear();
  }
}
