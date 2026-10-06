/** Runs at most `limit` tasks at once; refuses new work beyond `maxPending` waiting tasks. */
export class ConcurrencyQueue {
  private active = 0;
  private readonly pending: Array<() => Promise<void>> = [];

  constructor(private readonly limit: number, private readonly maxPending: number) {}

  get size(): number {
    return this.active + this.pending.length;
  }

  add(task: () => Promise<void>): boolean {
    if (this.pending.length >= this.maxPending) return false;
    this.pending.push(task);
    this.pump();
    return true;
  }

  private pump(): void {
    while (this.active < Math.max(1, this.limit) && this.pending.length > 0) {
      const task = this.pending.shift()!;
      this.active++;
      Promise.resolve()
        .then(task)
        .catch(() => undefined)
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }
}