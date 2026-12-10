import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { get } from '@/lib/apiClient';
import { AssuranceReview } from './AssuranceReview';

vi.mock('@/lib/apiClient', () => ({ get: vi.fn() }));
const files = [{ url: 'https://www.g2b.go.kr/1', name: '특수조건' }];
function openReview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>
    <AssuranceReview id="R26BD00314299" title="노트북 임차" files={files} />
  </QueryClientProvider>);
}

beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

it('선택한 조항만 인용하고 직접 편집한 의견과 확인 상태를 복원한다', async () => {
  vi.mocked(get).mockResolvedValue([{ seq: 1, url: files[0].url, complete: true, clauses: [
    { section: '2. 입찰 참가자격', line: 21, quote: '바. 착수 시 제조사 확약서 제출' },
    { section: '3. 제출 서류', line: 35, quote: '다른 자료로 대체 가능' },
  ] }]);
  const first = openReview();
  fireEvent.click(await screen.findByRole('checkbox', { name: /착수 시/ }));
  fireEvent.click(screen.getByRole('button', { name: /초안 만들기/ }));
  const draft = screen.getByLabelText('제출 의견') as HTMLTextAreaElement;
  expect(draft.value).toContain('바. 착수 시');
  expect(draft.value).not.toContain('다른 자료로');
  fireEvent.change(draft, { target: { value: '수정한 의견' } });
  expect(screen.getByRole('link', { name: /의견등록 열기/ })).toHaveAttribute('href', expect.stringContaining('bfSpecRegNo=R26BD00314299'));
  expect(screen.getByRole('combobox')).toHaveValue('초안 작성');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '기관 회신' } });
  first.unmount();
  openReview();
  expect(screen.getByLabelText('제출 의견')).toHaveValue('수정한 의견');
  expect(screen.getByRole('combobox')).toHaveValue('기관 회신');
});

it('색인하지 않은 첨부는 원문 확인 대상으로 표시한다', async () => {
  vi.mocked(get).mockResolvedValue([]);
  openReview();
  expect(await screen.findByText(/전체 본문 확인 필요/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /초안 만들기/ })).toBeNull();
});
