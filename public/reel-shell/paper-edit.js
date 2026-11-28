/* Paged notes and lists inside the torn envelope letter. */
(function () {
  function shell() {
    try {
      if (window.parent && window.parent !== window) return window.parent
    } catch (e) {}
    return window.top
  }
  function rid() {
    return 'pe' + Math.random().toString(36).slice(2, 11)
  }
  function cloneNote(p) {
    return {
      source: p.source || '',
      title: p.title || '',
      date: p.date || '',
      body: p.body || '',
      token: p.token || '',
    }
  }
  function cloneList(p) {
    return {
      source: p.source || '',
      title: p.title || '',
      items: (p.items || []).map((it) => ({ text: it.text || '', done: !!it.done })),
      token: p.token || '',
    }
  }
  function blankNote() {
    const since = (window.CONTENT && window.CONTENT.since) || ''
    return { source: '', title: '', date: since, body: '' }
  }
  function blankList() {
    return { source: '', title: '', items: [] }
  }
  function text(el) {
    return (el && el.textContent ? el.textContent : '').trim()
  }
  function noteBody(el) {
    if (!el) return ''
    if (typeof el.innerText === 'string') return el.innerText.trim()
    let out = ''
    const blockRe = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|SECTION|ARTICLE)$/i
    const visit = (node) => {
      if (node.nodeType === 3) {
        out += node.textContent || ''
        return
      }
      if (node.nodeType !== 1) return
      const name = node.tagName
      if (name === 'BR') {
        out += '\n'
        return
      }
      const block = blockRe.test(name)
      if (block && out && out.slice(-1) !== '\n') out += '\n'
      for (let i = 0; i < node.childNodes.length; i++) visit(node.childNodes[i])
      if (block && out && out.slice(-1) !== '\n') out += '\n'
    }
    visit(el)
    return out.trim()
  }

  window.PAPER = {
    mount({ kind, root }) {
      const isList = kind === 'list'
      const letter = document.getElementById('letter')
      const nameW = document.getElementById('nameW')
      if (nameW) nameW.textContent = isList ? '清单' : '留言'

      const corners = root.querySelectorAll('.corner')
      if (corners[0]) corners[0].textContent = isList ? '04 · 清单' : '03 · 来信'
      if (corners[1]) corners[1].textContent = isList ? '04 / 05' : '03 / 05'

      const pages = (() => {
        const src =
          (window.CONTENT && window.CONTENT.papers && window.CONTENT.papers[isList ? 'lists' : 'notes']) || []
        if (!src.length) return [isList ? blankList() : blankNote()]
        return src.map(isList ? cloneList : cloneNote)
      })()
      let idx = 0
      const waits = new Map()
      const held = new Map()
      const heldWait = new Map()
      let saving = 0
      let saveFlight = null
      let queuedVault = null
      let listRev = 0

      function clonePage(p) {
        return isList ? cloneList(p) : cloneNote(p)
      }
      function assignPage(target, slot) {
        target.source = slot.source || ''
        target.title = slot.title || ''
        target.token = slot.token || ''
        if (isList) target.items = (slot.items || []).map((it) => ({ text: it.text || '', done: !!it.done }))
        else {
          target.date = slot.date || ''
          target.body = slot.body || ''
        }
      }
      function normItems(items) {
        return (items || [])
          .map((it) => ({ text: (it.text || '').trim(), done: !!it.done }))
          .filter((it) => it.text !== '')
      }
      function samePaper(a, b) {
        if (!a || !b) return false
        if ((a.title || '').trim() !== (b.title || '').trim()) return false
        if (String(a.date || '').trim() !== String(b.date || '').trim()) return false
        if (isList) {
          const ai = normItems(a.items)
          const bi = normItems(b.items)
          if (ai.length !== bi.length) return false
          for (let i = 0; i < ai.length; i++) {
            if (ai[i].text !== bi[i].text || ai[i].done !== bi[i].done) return false
          }
          return true
        }
        return (a.body || '').trim() === (b.body || '').trim()
      }
      function sourceFromResult(res) {
        if (!res) return ''
        if (typeof res.source === 'string' && res.source) return res.source
        if (res.page && typeof res.page.source === 'string' && res.page.source) return res.page.source
        if (typeof res.newId === 'string' && res.newId) return res.newId
        return ''
      }
      function fulfillHeld(token, source) {
        const waiters = heldWait.get(token) || []
        heldWait.delete(token)
        waiters.forEach((fn) => fn(source || ''))
      }
      function waitHeldSource(token) {
        const existing = pages.find((p) => p.token === token && p.source)
        if (existing) return Promise.resolve(existing.source)
        return new Promise((resolve) => {
          const timer = setTimeout(() => resolve(''), 30000)
          const list = heldWait.get(token) || []
          list.push((source) => {
            clearTimeout(timer)
            resolve(source || '')
          })
          heldWait.set(token, list)
        })
      }

      if (!document.getElementById('pe-style')) {
        const st = document.createElement('style')
        st.id = 'pe-style'
        st.textContent = [
          '.pe-title:empty::before,.pe-text:empty::before,.pe-list [contenteditable]:empty::before{content:attr(data-placeholder);color:rgba(110,88,70,.52);pointer-events:none}',
          '.pe-done{text-decoration:line-through;color:rgba(110,88,70,.68)!important}',
          '.pe-list .pe-row-del{opacity:.28;transition:opacity .2s}',
          '.pe-list > div:hover .pe-row-del,.pe-list > div:focus-within .pe-row-del{opacity:.85}',
          '@media (hover:none){.pe-list .pe-row-del{opacity:.72}}',
          '.pe-add::after{content:" 添一项";font:400 12px/1 var(--dr-font-body,LXGW WenKai,serif);letter-spacing:.06em}',
          '.pe-bar button.pe-armed{color:#A83425!important;font-weight:600;text-decoration:underline;text-underline-offset:4px}',
          '.pe-bar.coarse button.pe-armed{color:#D94E3B!important}',
          '.pe-bar button[data-dis="1"]{opacity:.28!important;cursor:default!important}',
        ].join('')
        document.head.appendChild(st)
      }

      const pageHead = letter.querySelector('.head')
      if (pageHead) pageHead.style.display = 'none'
      const oldPre = document.getElementById('type')
      if (oldPre) oldPre.remove()
      const oldSign = document.getElementById('signW')
      if (oldSign) oldSign.remove()

      const meta = document.createElement('div')
      meta.className = 'pe-meta'
      meta.style.cssText =
        'position:absolute;left:40px;right:40px;top:66px;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;font:400 10.5px/1.4 var(--dr-font-mono,"JB Mono",monospace);letter-spacing:.1em;color:var(--dr-ink-muted,#6E5846);pointer-events:none'
      const pagePos = document.createElement('span')
      pagePos.className = 'pe-pos'
      const metaRight = document.createElement('span')
      metaRight.style.cssText = 'display:flex;align-items:center;gap:10px'
      const listProg = document.createElement('span')
      listProg.className = 'pe-prog'
      listProg.style.cssText = 'font-family:var(--dr-font-body,"LXGW WenKai",serif);letter-spacing:.04em'
      const saveState = document.createElement('span')
      saveState.className = 'pe-saved'
      saveState.style.cssText =
        'font-family:var(--dr-font-body,"LXGW WenKai",serif);letter-spacing:.04em;color:var(--dr-vermilion-ink,#A83425);opacity:0;transition:opacity .3s'
      metaRight.append(listProg, saveState)
      meta.append(pagePos, metaRight)
      letter.appendChild(meta)

      let savedFade = 0
      const showSaved = (msg, autoHide) => {
        clearTimeout(savedFade)
        saveState.textContent = msg || ''
        saveState.style.opacity = msg ? '.88' : '0'
        if (msg && autoHide) {
          savedFade = setTimeout(() => {
            saveState.style.opacity = '0'
          }, 2400)
        }
      }

      const err = document.createElement('div')
      err.className = 'pe-err'
      err.style.cssText =
        'position:absolute;left:40px;right:40px;top:83px;z-index:5;font:400 12px/1.4 var(--dr-font-body,"LXGW WenKai",serif);color:var(--dr-vermilion-ink,#A83425);min-height:1.2em'
      letter.appendChild(err)
      const setErr = (m) => {
        err.textContent = m || ''
      }
      const failMsg = (reason) => {
        if (reason === 'title') return '先写标题'
        if (reason === 'locked') {
          try {
            shell().postMessage({ roll: 'open-sync' }, '*')
          } catch (e) {}
          return '请先点右上角上锁后重新输入口令'
        }
        return '没写上'
      }

      const titleEl = document.createElement('div')
      titleEl.className = 'pe-title'
      titleEl.contentEditable = 'true'
      titleEl.setAttribute('data-placeholder', isList ? '清单标题…' : '写一个标题…')
      titleEl.style.cssText =
        'position:absolute;left:40px;right:40px;top:28px;z-index:5;font:400 22px/1.35 var(--dr-font-display,Fraunces,"LXGW WenKai",serif);color:var(--dr-ink-paper,#231912);outline:none;border-bottom:1px solid rgba(110,88,70,.28);padding-bottom:6px'

      const bodyWrap = document.createElement('div')
      bodyWrap.className = 'pe-body'
      bodyWrap.style.cssText = 'position:absolute;left:40px;right:32px;top:102px;bottom:76px;z-index:4;overflow:auto'

      const dateEl = document.createElement('div')
      dateEl.className = 'pe-date'
      dateEl.contentEditable = 'true'
      dateEl.style.cssText =
        'font:400 10.5px/1.6 var(--dr-font-mono,"JB Mono",monospace);letter-spacing:.12em;text-transform:uppercase;color:var(--dr-ink-muted,#6E5846);margin-bottom:10px;outline:none'

      const bodyEl = document.createElement('div')
      bodyEl.className = 'pe-text'
      bodyEl.contentEditable = 'true'
      bodyEl.setAttribute('data-placeholder', '写点什么…')
      bodyEl.style.cssText =
        'font-weight:400;font-size:15px;line-height:1.85;font-family:var(--dr-font-body,"LXGW WenKai","Source Serif 4",serif);letter-spacing:.02em;color:var(--dr-ink-paper,#231912);min-height:140px;outline:none;white-space:pre-wrap'

      const listEl = document.createElement('div')
      listEl.className = 'pe-list'
      listEl.style.cssText = 'display:flex;flex-direction:column;gap:8px'

      const addRow = document.createElement('button')
      addRow.type = 'button'
      addRow.className = 'pe-add'
      addRow.textContent = '+'
      addRow.style.cssText =
        'align-self:stretch;margin-top:8px;border:1px dashed rgba(110,88,70,.35);border-radius:6px;background:rgba(110,88,70,.03);color:var(--dr-ink-muted,#6E5846);font-weight:400;font-size:15px;line-height:1;font-family:var(--dr-font-hand,Reenie,cursive);cursor:pointer;padding:8px 12px;text-align:left;transition:border-color .2s,color .2s'

      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
      const bar = document.createElement('div')
      bar.className = coarse ? 'pe-bar coarse' : 'pe-bar'
      bar.style.cssText = coarse
        ? 'position:fixed;left:12px;right:12px;bottom:max(12px, env(safe-area-inset-bottom));z-index:40;display:flex;flex-wrap:wrap;gap:8px 12px;justify-content:center;padding:10px 10px;background:rgba(22,16,12,.9);border:1px solid rgba(242,230,212,.14);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-radius:14px;box-shadow:0 14px 36px rgba(0,0,0,.55)'
        : 'position:absolute;left:28px;right:28px;bottom:16px;z-index:6;display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;padding-top:10px;border-top:1px solid rgba(110,88,70,.16)'
      const mkBtn = (label) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = label
        b.style.cssText = coarse
          ? 'border:0;background:transparent;color:#F2E6D4;font-size:16px;line-height:1.2;font-family:var(--dr-font-body,"LXGW WenKai",serif);letter-spacing:.06em;cursor:pointer;padding:10px 8px'
          : 'border:0;background:transparent;color:#6E5846;font-weight:400;font-size:11px;line-height:1.2;font-family:var(--dr-font-body,"LXGW WenKai",serif);letter-spacing:.06em;cursor:pointer;padding:4px 6px;opacity:.85;transition:opacity .2s,color .2s'
        b.onmouseenter = () => {
          b.style.opacity = '1'
        }
        b.onmouseleave = () => {
          b.style.opacity = '.85'
        }
        return b
      }
      const bPrev = mkBtn('上一篇')
      const bNext = mkBtn('下一篇')
      const bNew = mkBtn('新的一篇')
      const bRip = mkBtn('撕掉')
      const bScene = mkBtn('下一幕')
      if (!coarse) bScene.style.color = '#A83425'
      else bScene.style.color = '#E5A96D'
      ;[bPrev, bNext, bNew, bRip, bScene].forEach((b) => bar.appendChild(b))
      const btnFont = new Map()
      bar.querySelectorAll('button').forEach((b) => btnFont.set(b, b.style.fontSize))
      const deskBodySize = bodyEl.style.fontSize || '15px'
      let liveBodySize = ''
      const applyLiveBodySize = () => {
        const size = liveBodySize || deskBodySize
        if (bodyEl) bodyEl.style.fontSize = size
        listEl.querySelectorAll('[contenteditable]').forEach((txt) => {
          txt.style.fontSize = size
        })
      }
      const fitBar = (ev) => {
        const stage = document.getElementById('stage')
        const portrait = !!(stage && stage.classList.contains('portrait'))
        const phonewide = !!(stage && stage.classList.contains('phonewide'))
        const mode = portrait || phonewide
        bar.querySelectorAll('button').forEach((b) => {
          b.style.minHeight = mode ? '44px' : ''
          b.style.fontSize = mode ? '15px' : btnFont.get(b) || ''
        })
        if (portrait) liveBodySize = '17px'
        else if (phonewide) {
          const cover =
            (ev && ev.detail && ev.detail.cover) ||
            (stage && parseFloat(stage.style.getPropertyValue('--cover'))) ||
            1
          liveBodySize = 16 / cover + 'px'
        } else liveBodySize = ''
        applyLiveBodySize()
      }
      addEventListener('reel-fit', fitBar)
      const mountStage = document.getElementById('stage')
      const mountCover =
        (mountStage && parseFloat(mountStage.style.getPropertyValue('--cover'))) ||
        (window.ROLL && window.ROLL.view
          ? Math.max(window.ROLL.view().w / 1040, window.ROLL.view().h / 694)
          : 1)
      fitBar({ detail: { cover: mountCover } })

      if (isList) {
        bodyWrap.appendChild(listEl)
        bodyWrap.appendChild(addRow)
      } else {
        bodyWrap.appendChild(dateEl)
        bodyWrap.appendChild(bodyEl)
      }
      letter.appendChild(titleEl)
      letter.appendChild(bodyWrap)
      // 手机上整幕被缩进画框，纸上的字只有几像素，点不中。按钮挂到页面上，不跟画框一起缩小。
      if (coarse) {
        document.body.appendChild(bar)
        // 条在窄屏上会折成两行：按它现在真实的上沿，告诉竖屏的纸要在框底让出多少
        const reserveBar = () => {
          const frameBottom = root.getBoundingClientRect().bottom
          const barTop = bar.getBoundingClientRect().top
          root.style.setProperty('--pe-bar', Math.max(0, Math.ceil(frameBottom - barTop)) + 'px')
        }
        const pinBar = () => {
          const vv = window.visualViewport
          const gapBottom = vv ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) : 0
          const gapRight = vv ? Math.max(0, window.innerWidth - (vv.offsetLeft + vv.width)) : 0
          bar.style.bottom = Math.max(12, gapBottom + 12) + 'px'
          bar.style.left = ((vv ? vv.offsetLeft : 0) + 12) + 'px'
          bar.style.right = Math.max(12, gapRight + 12) + 'px'
          reserveBar()
        }
        pinBar()
        addEventListener('reel-fit', pinBar)
        if (window.visualViewport) {
          visualViewport.addEventListener('resize', pinBar)
          visualViewport.addEventListener('scroll', pinBar)
        }
      } else letter.appendChild(bar)

      function updateMeta(itemsOverride) {
        pagePos.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(pages.length).padStart(2, '0')
        bPrev.setAttribute('data-dis', idx <= 0 ? '1' : '0')
        bNext.setAttribute('data-dis', idx >= pages.length - 1 ? '1' : '0')
        if (isList) {
          const items = itemsOverride || (pages[idx] && pages[idx].items) || []
          const clean = normItems(items)
          const doneCount = clean.filter((it) => it.done).length
          listProg.textContent = clean.length ? doneCount + ' / ' + clean.length + ' 已完成' : ''
        } else {
          listProg.textContent = ''
        }
      }

      let ripArmTimer = 0
      function resetRipArm() {
        clearTimeout(ripArmTimer)
        delete bRip.dataset.armed
        bRip.classList.remove('pe-armed')
        bRip.textContent = '撕掉'
      }

      function renderListItems(items) {
        listEl.innerHTML = ''
        items.forEach((it, i) => {
          const row = document.createElement('div')
          row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:3px 0'
          const box = document.createElement('button')
          box.type = 'button'
          box.style.cssText =
            'width:16px;height:16px;border-radius:4px;border:1.2px solid ' +
            (it.done ? '#A83425' : 'rgba(110,88,70,.55)') +
            ';background:' +
            (it.done ? 'rgba(168,52,37,.1)' : 'transparent') +
            ';cursor:pointer;flex:none;padding:0;position:relative;transition:all .2s'
          if (it.done) {
            box.innerHTML = '<span style="position:absolute;left:1px;top:-4px;font:400 15px/1 Reenie,cursive;color:#A83425">✓</span>'
          }
          box.onclick = () => {
            it.done = !it.done
            syncList(items)
            renderListItems(items)
            updateMeta(items)
            noteListClick()
          }
          const txt = document.createElement('div')
          txt.contentEditable = 'true'
          txt.setAttribute('contenteditable', 'true')
          txt.setAttribute('data-placeholder', '记一条想做的事…')
          if (it.done) txt.className = 'pe-done'
          txt.textContent = it.text
          txt.style.cssText =
            'flex:1;font-weight:400;font-size:15px;line-height:1.6;font-family:var(--dr-font-body,"LXGW WenKai","Source Serif 4",serif);color:var(--dr-ink-paper,#231912);outline:none;border-bottom:1px dotted rgba(110,88,70,.24);min-height:1.5em'
          txt.addEventListener('input', () => {
            it.text = txt.textContent || ''
          })
          const del = document.createElement('button')
          del.type = 'button'
          del.className = 'pe-row-del'
          del.textContent = '×'
          del.style.cssText =
            'border:0;background:transparent;color:#A83425;font:400 16px/1 sans-serif;cursor:pointer;padding:0 5px'
          del.onclick = () => {
            items.splice(i, 1)
            syncList(items)
            renderListItems(items)
            updateMeta(items)
            noteListClick()
          }
          if (liveBodySize) txt.style.fontSize = liveBodySize
          row.append(box, txt, del)
          listEl.appendChild(row)
        })
        updateMeta(items)
      }

      function collectListItems() {
        const items = []
        listEl.querySelectorAll(':scope > div').forEach((row) => {
          const txt = row.querySelector('[contenteditable]')
          const box = row.querySelector('button')
          const done = !!(box && box.innerHTML.indexOf('✓') >= 0)
          items.push({ text: text(txt), done })
        })
        return items
      }

      function readPage() {
        const page = pages[idx]
        if (isList) {
          return {
            source: page.source || '',
            title: text(titleEl),
            items: collectListItems(),
          }
        }
        return {
          source: page.source || '',
          title: text(titleEl),
          date: text(dateEl),
          body: noteBody(bodyEl),
        }
      }

      function showPage() {
        setErr('')
        resetRipArm()
        const page = pages[idx]
        titleEl.textContent = page.title || ''
        if (isList) renderListItems(page.items.map((it) => ({ ...it })))
        else {
          dateEl.textContent = page.date || ''
          bodyEl.textContent = page.body || ''
          updateMeta()
        }
        letter.classList.add('done')
      }

      function writeLocal(page) {
        const cur = pages[idx]
        if (!cur) return
        const next = clonePage(page)
        next.token = cur.token || page.token || ''
        if (!next.source && cur.source) next.source = cur.source
        assignPage(cur, next)
      }

      function locate(page) {
        if (!page) return -1
        const at = pages.indexOf(page)
        if (at >= 0) return at
        if (page.token) {
          const ti = pages.findIndex((p) => p.token === page.token)
          if (ti >= 0) return ti
        }
        if (page.source) {
          const si = pages.findIndex((p) => p.source === page.source)
          if (si >= 0) return si
        }
        return -1
      }

      function removePage(page) {
        const at = pages.indexOf(page)
        if (at < 0) return
        pages.splice(at, 1)
        if (!pages.length) {
          pages.push(isList ? blankList() : blankNote())
          idx = 0
        } else if (idx > at) idx--
        else if (idx >= pages.length) idx = pages.length - 1
        showPage()
      }

      function applyVault(incomingRaw) {
        if (pages[idx]) writeLocal(readPage())
        const incoming = (incomingRaw || []).map(clonePage)
        const current = pages[idx]
        const claimed = new Set()
        const keepLocal = new Set()
        const owned = new Set()
        pages.forEach((p) => {
          if (p.source) owned.add(p.source)
        })
        pages.forEach((lp) => {
          if (lp.source) return
          const probe = lp.token && held.has(lp.token) ? held.get(lp.token) : lp
          const mi = incoming.findIndex(
            (rp, i) => !claimed.has(i) && rp.source && !owned.has(rp.source) && samePaper(probe, rp),
          )
          if (mi < 0) return
          lp.source = incoming[mi].source
          owned.add(lp.source)
          claimed.add(mi)
          if (!samePaper(lp, incoming[mi])) keepLocal.add(lp)
          if (lp.token) {
            const token = lp.token
            held.delete(token)
            fulfillHeld(token, lp.source)
          }
        })
        const next = []
        const placed = new Set()
        incoming.forEach((rp) => {
          if (!rp.source || next.some((p) => p.source === rp.source)) return
          const li = pages.findIndex((lp, i) => !placed.has(i) && lp.source === rp.source)
          if (li >= 0) {
            placed.add(li)
            const lp = pages[li]
            if (!keepLocal.has(lp)) {
              const fresh = clonePage(rp)
              fresh.token = lp.token || ''
              assignPage(lp, fresh)
            }
            lp.token = ''
            next.push(lp)
          } else next.push(clonePage(rp))
        })
        pages.forEach((lp, i) => {
          if (placed.has(i)) return
          if (lp.source && !lp.token) return
          next.push(lp)
        })
        if (!next.length) next.push(isList ? blankList() : blankNote())
        let nextIdx = 0
        if (current) {
          const ni = next.indexOf(current)
          if (ni >= 0) nextIdx = ni
          else if (current.source) {
            const si = next.findIndex((p) => p.source === current.source)
            if (si >= 0) nextIdx = si
          }
        }
        if (nextIdx >= next.length) nextIdx = next.length - 1
        pages.splice(0, pages.length, ...next)
        idx = nextIdx
        showPage()
      }

      function takeVault(incoming) {
        if (saving) {
          queuedVault = incoming
          return
        }
        applyVault(incoming)
      }

      function waitResult(id) {
        return new Promise((resolve) => {
          let timer
          const finish = (res) => {
            if (!waits.has(id)) return
            waits.delete(id)
            clearTimeout(timer)
            resolve(res)
          }
          waits.set(id, finish)
          timer = setTimeout(() => finish({ ok: false, reason: 'blob' }), 30000)
        })
      }

      function postSave(page) {
        const id = rid()
        const clean = isList
          ? { source: page.source || '', title: page.title || '', items: page.items || [] }
          : { source: page.source || '', title: page.title || '', date: page.date || '', body: page.body || '' }
        const payload = { roll: 'paper-save', kind, id, page: clean }
        try {
          shell().postMessage(payload, '*')
        } catch (e) {}
        return waitResult(id).then((res) => ({ res, page, id }))
      }

      function postDelete(source) {
        const id = rid()
        const payload = { roll: 'paper-delete', kind, id, source: source || '' }
        try {
          shell().postMessage(payload, '*')
        } catch (e) {}
        return waitResult(id)
      }

      addEventListener('message', (e) => {
        const d = e.data
        if (!d) return
        if (d.roll === 'paper-result' && d.id && waits.has(d.id)) {
          waits.get(d.id)(d)
          return
        }
        if (d.roll === 'vault-content' && d.content && d.content.papers) {
          takeVault(d.content.papers[isList ? 'lists' : 'notes'] || [])
        }
      })

      function substance(page) {
        if (isList) return normItems(page.items).length > 0
        return (page.body || '').trim() !== ''
      }
      function isBlankDraft(page) {
        return !page.source && !(page.title || '').trim() && !substance(page)
      }
      function needsTitle(page) {
        return !page.source && !(page.title || '').trim() && substance(page)
      }
      function dirty() {
        const cur = pages[idx]
        if (!cur) return false
        return !samePaper(readPage(), cur)
      }
      function saveCurrent() {
        if (saveFlight) return saveFlight
        const page = readPage()
        if (isBlankDraft(page)) {
          writeLocal(page)
          setErr('')
          return Promise.resolve(true)
        }
        if (needsTitle(page)) {
          setErr('先写标题')
          return Promise.resolve(false)
        }
        if (page.source && !dirty()) {
          writeLocal(page)
          setErr('')
          return Promise.resolve(true)
        }
        saveFlight = performSave().finally(() => {
          saveFlight = null
        })
        return saveFlight
      }
      function syncList(items) {
        const page = pages[idx]
        if (!page) return
        page.items = items.map((it) => ({ text: it.text || '', done: !!it.done }))
      }
      function noteListClick() {
        listRev++
        const flight = saveFlight
        const page = pages[idx]
        if (!flight || !page || !page.source) return
        void flight.then(() => {
          if (saveFlight) return
          void saveCurrent()
        })
      }
      function isPaperField(node) {
        if (!node || node.nodeType !== 1) return false
        if (node === titleEl || node === dateEl || node === bodyEl) return true
        return !!(isList && listEl.contains(node) && node.getAttribute('contenteditable') === 'true')
      }
      function isListRowControl(node) {
        if (!isList || !node || node.nodeType !== 1) return false
        if (node === addRow) return true
        const btn = node.closest && node.closest('button')
        return !!(btn && (btn === addRow || listEl.contains(btn)))
      }
      letter.addEventListener('focusout', (e) => {
        if (!isPaperField(e.target)) return
        if (isListRowControl(e.relatedTarget)) return
        if (!dirty()) return
        void saveCurrent()
      })

      async function performSave() {
        const target = pages[idx]
        if (!target) return false
        const listRevAtStart = listRev
        const page = readPage()
        let token = target.token || ''
        if (!page.source && token && held.has(token)) {
          const snap = held.get(token)
          const merged = clonePage(page)
          merged.token = token
          assignPage(target, merged)
          if (samePaper(snap, merged)) {
            setErr('')
            return true
          }
          const source = await waitHeldSource(token)
          if (!pages.includes(target)) return false
          if (!source) {
            setErr('没写上')
            return false
          }
          page.source = source
          target.source = source
        }

        const hadSource = !!page.source
        saving++
        showSaved('保存中…', false)
        try {
          const { res } = await postSave(page)
          if (!pages.includes(target)) return false
          if (!res.ok) {
            showSaved('', false)
            setErr(failMsg(res.reason))
            return false
          }
          const hinted = sourceFromResult(res)
          if (hinted) page.source = hinted
          if (!hadSource) {
            if (!token) token = rid()
            if (!page.source) held.set(token, clonePage(page))
            else held.delete(token)
          } else if (token) held.delete(token)
          if (!page.source && target.source && samePaper(target, page)) {
            page.source = target.source
            if (token) held.delete(token)
          }
          if (!pages.includes(target)) return false
          const slot = clonePage(page)
          if (isList && listRev !== listRevAtStart) {
            slot.items = readPage().items.map((it) => ({ text: it.text || '', done: !!it.done }))
          }
          slot.token = hadSource ? target.token || '' : token
          assignPage(target, slot)
          setErr('')
          showSaved('已存妥', true)
          return true
        } finally {
          saving--
          if (saving === 0 && queuedVault) {
            const incoming = queuedVault
            queuedVault = null
            applyVault(incoming)
          }
        }
      }

      bPrev.onclick = async () => {
        const page = pages[idx]
        if (!page || pages.indexOf(page) <= 0) return
        if (!(await saveCurrent())) return
        const at = locate(page)
        if (at <= 0) return
        idx = at - 1
        showPage()
      }
      bNext.onclick = async () => {
        const page = pages[idx]
        if (!page || pages.indexOf(page) >= pages.length - 1) return
        if (!(await saveCurrent())) return
        const at = locate(page)
        if (at < 0 || at >= pages.length - 1) return
        idx = at + 1
        showPage()
      }
      bNew.onclick = async () => {
        const page = pages[idx]
        if (!page) return
        const adding = !isBlankDraft(readPage())
        if (!(await saveCurrent())) return
        if (!adding) return
        const at = locate(page)
        if (at < 0) return
        idx = at
        pages.push(isList ? blankList() : blankNote())
        idx = pages.length - 1
        showPage()
      }
      bRip.onclick = async () => {
        const page = pages[idx]
        if (!page) return
        const needsConfirm = !!(page.source || saveFlight || (page.token && held.has(page.token)))
        if (needsConfirm && !bRip.dataset.armed) {
          bRip.dataset.armed = '1'
          bRip.classList.add('pe-armed')
          bRip.textContent = '确认撕掉？'
          clearTimeout(ripArmTimer)
          ripArmTimer = setTimeout(resetRipArm, 3200)
          return
        }
        resetRipArm()
        if (saveFlight) await saveFlight
        if (!page.source && page.token && held.has(page.token)) {
          const source = await waitHeldSource(page.token)
          if (!source) {
            setErr('没写上')
            return
          }
          const res = await postDelete(source)
          if (!res.ok) {
            setErr(failMsg(res.reason))
            return false
          }
          held.delete(page.token)
          const at = pages.includes(page) ? pages.indexOf(page) : pages.findIndex((p) => p.source === source)
          if (at >= 0) removePage(pages[at])
          return
        }
        if (!page.source) {
          if (page.token) {
            held.delete(page.token)
            fulfillHeld(page.token, '')
          }
          if (pages.includes(page)) removePage(page)
          return
        }
        const source = page.source
        const res = await postDelete(source)
        if (!res.ok) {
          setErr(failMsg(res.reason))
          return
        }
        const at = pages.includes(page) ? pages.indexOf(page) : pages.findIndex((p) => p.source === source)
        if (at >= 0) removePage(pages[at])
      }
      bScene.onclick = async () => {
        const page = pages[idx]
        if (!page) return
        if (!(await saveCurrent())) return
        if (locate(page) < 0) return
        window.ROLL.done('cross')
      }

      addRow.onclick = () => {
        const page = pages[idx]
        if (!page) return
        page.items = collectListItems()
        page.items.push({ text: '', done: false })
        renderListItems(page.items.map((it) => ({ ...it })))
        noteListClick()
      }

      showPage()
      window.ROLL.prep()
    },
  }
})()
