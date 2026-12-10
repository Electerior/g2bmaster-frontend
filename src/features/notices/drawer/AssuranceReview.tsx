import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/apiClient';
import type { NoticeAttachment } from '@/api/search';

interface Clause { section: string; line: number; quote: string }
interface FileReview { seq: number; url: string; complete: boolean; clauses: Clause[] }
interface Props { id: string; title: string; files: NoticeAttachment[]; updatedAt?: string | null }
const stages = ['검토 중', '초안 작성', '접수 확인', '기관 회신', '본공고 반영 확인'] as const;
type Stage = typeof stages[number];
interface ReviewNote { draft: string; stage: Stage; result: string }
const initialNote: ReviewNote = { draft: '', stage: '검토 중', result: '' };

function readNote(key: string): ReviewNote {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    if (value && typeof value.draft === 'string' && typeof value.result === 'string' && stages.includes(value.stage)) return value;
  } catch { /* 저장 공간을 사용할 수 없어도 원문 검토는 가능하다. */ }
  return initialNote;
}

function makeDraft(id: string, title: string, evidence: string[]) {
  return [
    '[공개규격]', `${title} (${id})`, ...evidence,
    '', '[건의사유 및 요청사항]',
    '위 조항에서 제조사 또는 지정 유통사의 확약을 요구하는 부분을 삭제해 주시기 바랍니다. 특정 발급처의 협조 여부에 따라 정품 공급과 유지보수가 가능한 업체도 참여를 포기할 수 있습니다.',
    '정품 공급은 거래증빙·제품 일련번호·보증 조회 결과 등으로, 기술지원 역량은 장애 대응 및 수리·교환 계획 등으로 입증할 수 있도록 동등한 증빙을 허용해 주시기 바랍니다.',
    '규격표·제출서류·평가기준에 같은 요건이 반복되거나 미제출에 따른 불이익이 규정되어 있다면 함께 수정해 주시기 바랍니다. 해당 확약서가 반드시 필요하다면 대체 증빙을 인정하기 어려운 구체적 사유를 회신해 주시기 바랍니다.',
  ].join('\n');
}

export function AssuranceReview({ id, title, files, updatedAt }: Props) {
  const storageKey = `g2b:pre-spec-review:${id}`;
  const [note, setNote] = useState(() => readNote(storageKey));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [message, setMessage] = useState('');
  const query = useQuery({
    queryKey: ['assurance-review', id, updatedAt],
    queryFn: () => get<FileReview[]>(`/api/search/notices/${encodeURIComponent(id)}/assurance-review`),
    staleTime: 60_000,
  });
  const reviews = query.data ?? [];
  const entries = files.filter(file => file.url).map(file => {
    const review = reviews.find(row => row.url === file.url);
    return { file, review };
  });
  const options = entries.flatMap(({ file, review }) => (review?.clauses ?? []).map((clause, i) => ({
    key: JSON.stringify([file.url, clause.line, i, clause.quote]),
    location: [file.name || `첨부 ${review?.seq}`, clause.section, `본문 ${clause.line}행`].filter(Boolean).join(' · '),
    quote: clause.quote,
  })));
  const evidence = options.filter(option => selected.has(option.key));
  function save(change: Partial<ReviewNote>) {
    const next = { ...note, ...change };
    setNote(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setMessage('');
    } catch {
      setMessage('이 브라우저에 저장할 수 없습니다. 창을 닫기 전에 작성 내용을 복사해 주세요.');
    }
  }
  function toggle(key: string) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return (
    <section className="drawer-section assurance-review" aria-label="확약서 검토">
      <h3 className="drawer-section-label">확약서 검토</h3>
      {query.isPending ? <p role="status">첨부 원문 확인 중…</p> : query.isError ? (
        <p role="alert">검토 자료를 불러오지 못했습니다. <button type="button" onClick={() => void query.refetch()}>다시 조회</button></p>
      ) : (
        <>
          {!entries.length && <p>첨부 목록이 없습니다. 나라장터 원문을 확인해 주세요.</p>}
          {entries.filter(({ review }) => !review?.complete).map(({ file }) => (
            <p key={file.url}><a href={file.url} target="_blank" rel="noreferrer">{file.name || '첨부'}</a> · 전체 본문 확인 필요</p>
          ))}
          {entries.length > 0 && !options.length && <p>확인 가능한 본문에서 확약 문구를 찾지 못했습니다.</p>}
          {options.length > 0 && <fieldset><legend>의견에 포함할 원문 선택</legend>
            {options.map(option => <label key={option.key} className="assurance-clause">
              <input type="checkbox" checked={selected.has(option.key)} onChange={() => toggle(option.key)} />
              <span><small>{option.location}</small>{option.quote}</span>
            </label>)}
          </fieldset>}
          {options.length > 0 && <button type="button" disabled={!evidence.length} onClick={() => {
            const draft = makeDraft(id, title, evidence.map(e => `• ${e.location}\n“${e.quote}”`));
            if (note.draft && !window.confirm('편집한 의견을 선택한 원문의 새 초안으로 교체할까요?')) return;
            save({ draft, stage: note.stage === '검토 중' ? '초안 작성' : note.stage });
          }}>선택한 원문으로 의견 초안 만들기</button>}
        </>
      )}
      <label>제출 의견<textarea rows={note.draft ? 9 : 2} value={note.draft}
        onChange={event => save({ draft: event.target.value })} /></label>
      <div className="drawer-actions">
        <button type="button" disabled={!note.draft} onClick={async () => {
          try { await navigator.clipboard.writeText(note.draft); setMessage('의견을 복사했습니다.'); }
          catch { setMessage('제출 의견을 선택해 직접 복사해 주세요.'); }
        }}>의견 복사</button>
        <a href={`https://www.g2b.go.kr/link/PRVA004_02/?bfSpecRegNo=${encodeURIComponent(id)}`}
          target="_blank" rel="noreferrer">나라장터 의견등록 열기 ↗</a>
      </div>
      <label>진행 상태 (이 브라우저에 기록)<select value={note.stage}
        onChange={event => save({ stage: event.target.value as Stage })}>
        {stages.map(stage => <option key={stage}>{stage}</option>)}
      </select></label>
      <label>회신·본공고 확인 메모<textarea rows={2} value={note.result} onChange={event => save({ result: event.target.value })} /></label>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
