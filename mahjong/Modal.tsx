import { Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Art'

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog className="modal" ref={ref} aria-label={title} onCancel={close}
    onClick={e => { if (e.target === ref.current) close() }}>
    <article>
      <header><h2>{title}</h2><button onClick={close} aria-label="关闭" className="text-btn"><Icon name="close"/></button></header>
      <div className="modal-body"><Suspense fallback={<p role="status">正在加载…</p>}>{children}</Suspense></div>
    </article>
  </dialog>
}
