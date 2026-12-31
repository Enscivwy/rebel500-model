import { createHistory, record, redo, undo } from './history';

describe('history', () => {
  it('undoes and redoes in order', () => {
    let history = record(record(createHistory(1), 2), 3);
    history = undo(history);
    expect(history.present).toBe(2);
    history = undo(history);
    expect(history.present).toBe(1);
    expect(undo(history)).toBe(history);
    history = redo(history);
    expect(history.present).toBe(2);
    expect(history.future).toEqual([3]);
  });

  it('drops the redo branch on a new change', () => {
    const history = record(undo(record(createHistory('a'), 'b')), 'c');
    expect(history.future).toEqual([]);
    expect(redo(history)).toBe(history);
    expect(history.past).toEqual(['a']);
  });

  it('keeps at most the limit of past values', () => {
    let history = createHistory(0);
    for (let i = 1; i <= 10; i++) history = record(history, i, 3);
    expect(history.past).toEqual([7, 8, 9]);
  });
});
