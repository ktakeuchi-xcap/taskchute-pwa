import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AnchoredCard } from './anchored-card';
import { PillSelect } from './pill-select';

const groups = [
  {
    label: 'To-do',
    options: [{ value: 'a', label: '未着手', colors: { bg: '#444', dot: '#ddd', text: '#ddd' } }],
  },
  {
    label: 'Complete',
    options: [{ value: 'b', label: '完了', colors: { bg: '#354', dot: '#596', text: '#eee' } }],
  },
];

function press(el: Element) {
  fireEvent.pointerDown(el);
  fireEvent.click(el);
}

describe('PillSelect inside an AnchoredCard', () => {
  it('chooses an option without the card closing on the press in the floating menu', () => {
    const onChange = vi.fn();
    const onClose = vi.fn();
    render(
      <AnchoredCard anchor={new DOMRect(100, 100, 50, 20)} onClose={onClose} label="詳細">
        <PillSelect
          ariaLabel="ステータス"
          value="a"
          groups={groups}
          onChange={onChange}
          placeholder="-"
        />
      </AnchoredCard>,
    );
    press(screen.getByRole('button', { name: 'ステータス' }));
    press(screen.getByRole('option', { name: '完了' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('still closes the card on a press truly outside', () => {
    const onClose = vi.fn();
    render(
      <>
        <button type="button">外</button>
        <AnchoredCard anchor={new DOMRect(100, 100, 50, 20)} onClose={onClose} label="詳細">
          <span>中身</span>
        </AnchoredCard>
      </>,
    );
    fireEvent.pointerDown(screen.getByRole('button', { name: '外' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps keys inside the menu (Esc closes the menu, not the card)', () => {
    const onClose = vi.fn();
    render(
      <AnchoredCard anchor={new DOMRect(100, 100, 50, 20)} onClose={onClose} label="詳細">
        <PillSelect
          ariaLabel="ステータス"
          value="a"
          groups={groups}
          onChange={() => {}}
          placeholder="-"
        />
      </AnchoredCard>,
    );
    press(screen.getByRole('button', { name: 'ステータス' }));
    fireEvent.keyDown(screen.getByRole('option', { name: '未着手' }), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
