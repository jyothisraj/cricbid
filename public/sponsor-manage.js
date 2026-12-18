function setupSponsorPreview(form, currentLogo) {
    const { logo, logoUrl } = form.elements;
    const preview = form.querySelector('#sponsorPreview');
    const save = form.querySelector('[type=submit]');
    let timer, objectUrl, source;

    function clear() {
        clearTimeout(timer);
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = source = null;
        const existing = currentLogo();
        save.disabled = !existing;
        preview.textContent = 'Select a file or paste an image URL to preview the logo.';
        if (existing) {
            preview.textContent = 'Keep the current logo or select a replacement.';
            if (existing.isConnected) {
                const copy = existing.cloneNode();
                copy.style.cssText = 'display:block;margin:0 auto 8px;object-fit:contain';
                preview.prepend(copy);
            }
        }
    }

    function display(src, value) {
        const image = new Image();
        image.alt = 'Sponsor logo preview';
        image.referrerPolicy = 'no-referrer';
        image.style.cssText = 'width:100%;height:160px;object-fit:contain;display:block';
        image.onload = () => {
            if (!preview.contains(image)) return;
            source = value;
            save.disabled = false;
        };
        image.onerror = () => {
            if (preview.contains(image)) preview.textContent = 'Cannot display this logo. Choose a JPG or PNG or check the image URL.';
        };
        preview.replaceChildren(image);
        image.src = src;
    }

    logo.onchange = () => {
        clear();
        const file = logo.files[0];
        if (!file) return;
        save.disabled = true;
        logoUrl.value = '';
        if (file.size > 5242880 || !['image/jpeg', 'image/png'].includes(file.type)) {
            preview.textContent = 'Choose a JPG or PNG up to 5 MB.';
            return;
        }
        objectUrl = URL.createObjectURL(file);
        display(objectUrl, file);
    };
    logoUrl.oninput = () => {
        clear();
        logo.value = '';
        const url = logoUrl.value.trim();
        if (!url) return;
        save.disabled = true;
        if (!logoUrl.validity.valid || !/^https?:\/\//i.test(url)) {
            preview.textContent = 'Enter a complete HTTP or HTTPS image URL.';
            return;
        }
        preview.textContent = 'Loading logo…';
        timer = setTimeout(() => {
            const src = getDisplayImageUrl(url);
            display(src, src);
        }, 300);
    };
    form.onreset = clear;
    clear();
    return async () => {
        if (!source) throw new Error('Wait for a valid logo preview before saving.');
        if (typeof source !== 'string') return source;
        const response = await fetch(source, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null);
        if (!response?.ok) throw new Error('Cannot download the logo from this site. Upload the image file instead.');
        if (Number(response.headers.get('content-length')) > 5242880) throw new Error('Choose a logo up to 5 MB.');
        return response.blob();
    };
}

function initSponsorManager(eventCode) {
    const page = document.getElementById('tab-sponsors');
    const form = page.querySelector('form');
    const status = page.querySelector('[role=status]');
    const list = page.querySelector('#sponsorList');
    const overview = page.querySelector('#sponsorOverview');
    const table = page.querySelector('#sponsorTable');
    const count = page.querySelector('#sponsorCount');
    const add = page.querySelector('#addSponsor');
    const selector = page.querySelector('#sponsorTournament');
    const selected = eventCode || selector.value || activeEventCode;
    selector.replaceChildren(...allEvents.map(event =>
        new Option(event.eventCode + ' - ' + event.eventName, event.eventCode)
    ));
    if (allEvents.some(event => event.eventCode === selected)) selector.value = selected;
    eventCode = selector.value;
    const view = Symbol();
    page.currentView = view;
    form.reset();
    let editing = null;
    const getLogo = setupSponsorPreview(form, () => editing?.logo);
    list.replaceChildren();
    table.hidden = true;
    count.hidden = true;
    add.disabled = true;
    function showList() {
        editing = null;
        form.reset();
        form.hidden = true;
        overview.hidden = false;
        overview.append(status);
        status.textContent = list.rows.length ? '' : 'No sponsors yet.';
    }
    showList();
    if (!eventCode) {
        status.textContent = 'Waiting for tournaments…';
        return;
    }
    let adminCode = adminAccessCode;
    function openForm(sponsor) {
        editing = sponsor;
        form.reset();
        page.querySelector('#sponsorFormTitle').textContent = sponsor ? 'Edit Sponsor' : 'Add Sponsor';
        form.elements.code.value = sponsor?.code || '';
        form.elements.title.value = sponsor?.title || '';
        form.elements.description.value = sponsor?.description || '';
        overview.hidden = true;
        form.hidden = false;
        page.querySelector('#sponsorEventName').textContent = selector.selectedOptions[0].text;
        form.append(status);
        status.textContent = '';
        form.elements.code.focus();
    }
    add.onclick = () => openForm(null);
    page.querySelector('#backToSponsors').onclick = showList;

    function renderSponsor({ code, title, description, fileId }) {
        const row = document.createElement('tr');
        const logo = new Image(80, 52);
        logo.style.objectFit = 'contain';
        logo.alt = code;
        logo.referrerPolicy = 'no-referrer';
        const id = encodeURIComponent(fileId);
        function unavailable() {
            const link = document.createElement('a');
            link.href = 'https://drive.google.com/file/d/' + id + '/view';
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'View logo in Drive';
            logo.replaceWith(link);
        }
        logo.onerror = () => {
            logo.onerror = async () => {
                logo.onerror = unavailable;
                const result = await apiPost({ action: 'getSponsorLogo', eventCode, adminCode, code, fileId });
                if (page.currentView !== view || !logo.isConnected) return;
                if (/^data:image\/(jpeg|png);base64,/.test(result?.imageUrl)) logo.src = result.imageUrl;
                else unavailable();
            };
            logo.src = 'https://drive.google.com/thumbnail?id=' + id + '&sz=w300';
        };
        logo.src = 'https://lh3.googleusercontent.com/d/' + id;
        row.insertCell().append(logo);
        const codeCell = row.insertCell();
        codeCell.style.cssText = 'color:var(--primary);font-weight:700;overflow-wrap:anywhere';
        codeCell.textContent = code;
        const titleCell = row.insertCell();
        titleCell.style.overflowWrap = 'anywhere';
        titleCell.textContent = title || '\u2014';
        const descriptionCell = row.insertCell();
        descriptionCell.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-width:360px';
        descriptionCell.textContent = description || '\u2014';
        const edit = document.createElement('button');
        edit.className = 'btn btn-sm btn-outline';
        edit.textContent = 'Edit';
        edit.style.marginRight = '8px';
        edit.onclick = () => openForm({ code, title, description, fileId, logo });
        const remove = document.createElement('button');
        remove.className = 'btn btn-sm btn-danger';
        remove.textContent = 'Delete';
        remove.onclick = () => {
            if (confirm('Delete ' + (title ? title + ' (' + code + ')' : code) + ' and its logo from ' + eventCode + '?'))
                request('deleteSponsor', { code, fileId });
        };
        const actions = row.insertCell();
        actions.style.textAlign = 'right';
        actions.append(edit, remove);
        return row;
    }

    async function request(action, fields = {}) {
        page.querySelectorAll('button,input,textarea').forEach(el => el.disabled = true);
        status.textContent = action === 'listSponsors' ? 'Loading sponsors…' : 'Saving…';
        try {
            if (action === 'addSponsor' || (action === 'editSponsor' &&
                (form.elements.logo.files.length || form.elements.logoUrl.value.trim()))) {
                const file = await getLogo();
                if (file.size > 5242880 || !['image/jpeg', 'image/png'].includes(file.type))
                    throw new Error('Choose a JPG or PNG up to 5 MB.');
                fields.base64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result.split(',')[1]);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsDataURL(file);
                });
            }
            const send = () => apiPost({ action, eventCode, adminCode, ...fields });
            let result = await send();
            if (page.currentView !== view) return;
            if (result.authRequired) {
                adminCode = prompt('Enter sponsor admin code');
                if (adminCode) result = await send();
                if (page.currentView !== view) return;
            }
            if (result.error || !Array.isArray(result.sponsors))
                throw new Error(result.error || 'Sponsor service unavailable.');
            list.replaceChildren(...result.sponsors.map(renderSponsor));
            const total = result.sponsors.length;
            count.textContent = total + (total === 1 ? ' Sponsor' : ' Sponsors');
            count.hidden = false;
            table.hidden = !total;
            showList();
        } catch (error) {
            if (page.currentView === view) status.textContent = error.message;
        } finally {
            if (page.currentView === view) page.querySelectorAll('button,input,textarea').forEach(el => el.disabled = false);
        }
    }

    form.onsubmit = e => {
        e.preventDefault();
        request(editing ? 'editSponsor' : 'addSponsor', {
            code: form.elements.code.value,
            title: form.elements.title.value,
            description: form.elements.description.value,
            originalCode: editing?.code,
            fileId: editing?.fileId
        });
    };
    request('listSponsors');
}
