document.addEventListener('DOMContentLoaded', () => {
    initDiseaseModalEvents();
    initDiseaseSearchEvents();
    renderRecentSearches();
    preloadAllDiseasesForSearch();
    loadMyDiseases();
});

const TEMP_USER_ID = 16;
const RECENT_SEARCH_STORAGE_KEY = `recent_disease_searches_user_${TEMP_USER_ID}`;
const MAX_RECENT_SEARCHES = 5;

const SEARCH_CATEGORIES = [
    '머리', '폐', '간', '신장', '뼈/관절',
    '심장', '위', '장', '여성질환', '근육', '피'
];

let loadedMyDiseases = [];
let allDbDiseases = [];
let currentModalDisease = null; // 현재 상세 팝업에 표시 중인 질병 정보

function getDiseaseEntity(item) {
    return item?.disease && typeof item.disease === 'object' ? item.disease : item;
}

function getDiseaseId(itemOrDisease) {
    const entity = getDiseaseEntity(itemOrDisease);
    return entity?.id ?? entity?.diseaseId ?? itemOrDisease?.diseaseId ?? null;
}

function getRecordId(item) {
    return item?.myDiseaseId ?? item?.id ?? item?.userDiseaseId ?? getDiseaseEntity(item)?.id;
}

function getSortTimestamp(item) {
    const entity = getDiseaseEntity(item);
    const dateCandidate =
        item?.createdAt ?? item?.createdDate ?? item?.regDate ??
        entity?.createdAt ?? entity?.createdDate ?? entity?.regDate;

    if (dateCandidate) {
        const parsed = Date.parse(dateCandidate);
        if (!Number.isNaN(parsed)) return parsed;
    }
    const numericId = Number(getRecordId(item) ?? 0);
    return Number.isNaN(numericId) ? 0 : numericId;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function splitToList(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val.map(v => String(v).trim()).filter(Boolean);
    return String(val).split(',').map(s => s.trim()).filter(Boolean);
}

function findDbDiseaseByName(name) {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return null;
    return allDbDiseases.find(d => String(d?.name || '').trim().toLowerCase() === target) || null;
}

// =============================================================
//  1. DB 질병 목록 로드 & 검색 / 연관 검색 / 최근 검색어(5개)
// =============================================================
async function preloadAllDiseasesForSearch() {
    try {
        const responses = await Promise.all(
            SEARCH_CATEGORIES.map(async (category) => {
                const res = await fetch(`/api/diseases/${encodeURIComponent(category)}`);
                if (!res.ok) return [];
                const data = await res.json();
                const list = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
                return list.map(d => ({
                    ...d,
                    category: d.category || category
                }));
            })
        );

        const uniqueMap = new Map();
        responses.flat().forEach((disease) => {
            const name = (disease?.name || '').trim();
            if (!name) return;
            const key = disease?.id != null ? `id_${disease.id}` : `name_${name}`;
            if (!uniqueMap.has(key)) {
                uniqueMap.set(key, disease);
            }
        });

        allDbDiseases = Array.from(uniqueMap.values());
        cleanAndRenderRecentSearches();
    } catch (error) {
        console.error('전체 질병 목록 로드 실패:', error);
    }
}

function initDiseaseSearchEvents() {
    const inputEl = document.getElementById('disease-search-input');
    const clearBtn = document.getElementById('disease-search-clear-btn');
    const autocompleteBox = document.getElementById('disease-autocomplete-box');

    if (!inputEl || !autocompleteBox) return;

    inputEl.addEventListener('input', () => {
        const keyword = inputEl.value.trim();
        if (clearBtn) {
            clearBtn.style.display = keyword ? 'inline-flex' : 'none';
        }
        renderAutocompleteResults(keyword);
    });

    inputEl.addEventListener('focus', () => {
        const keyword = inputEl.value.trim();
        if (keyword) {
            renderAutocompleteResults(keyword);
        }
    });

    inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const keyword = inputEl.value.trim();
            if (!keyword) return;

            const matches = findMatchingDiseases(keyword);
            if (matches.length > 0) {
                addRecentSearch(matches[0].name);
                autocompleteBox.style.display = 'none';
                openDiseaseDetailModal(matches[0]);
            } else {
                renderAutocompleteResults(keyword);
            }
        }
    });

    clearBtn?.addEventListener('click', () => {
        inputEl.value = '';
        clearBtn.style.display = 'none';
        autocompleteBox.style.display = 'none';
        autocompleteBox.innerHTML = '';
        inputEl.focus();
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.disease-search-section')) {
            autocompleteBox.style.display = 'none';
        }
    });
}

function findMatchingDiseases(keyword) {
    const normalized = keyword.toLowerCase();
    return allDbDiseases.filter(disease => {
        const name = String(disease?.name || '').trim().toLowerCase();
        return name.startsWith(normalized);
    });
}

function renderAutocompleteResults(keyword) {
    const autocompleteBox = document.getElementById('disease-autocomplete-box');
    if (!autocompleteBox) return;

    if (!keyword) {
        autocompleteBox.style.display = 'none';
        autocompleteBox.innerHTML = '';
        return;
    }

    const matches = findMatchingDiseases(keyword);
    autocompleteBox.style.display = 'flex';

    if (matches.length === 0) {
        autocompleteBox.innerHTML = `
            <div class="autocomplete-empty">
                질병 추가 대기 중....
            </div>
        `;
        return;
    }

    autocompleteBox.innerHTML = matches.map((disease, idx) => {
        const name = String(disease.name || '');
        const category = String(disease.category || '건강 정보');
        const safeCategory = escapeHtml(category);

        const prefixLen = keyword.length;
        const highlightedName = `<strong>${escapeHtml(name.slice(0, prefixLen))}</strong>${escapeHtml(name.slice(prefixLen))}`;

        return `
            <button type="button" class="autocomplete-item" data-match-index="${idx}">
                <span class="autocomplete-name">${highlightedName}</span>
                <span class="autocomplete-category">${safeCategory}</span>
            </button>
        `;
    }).join('');

    const buttons = autocompleteBox.querySelectorAll('.autocomplete-item');
    buttons.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
            const selectedDisease = matches[idx];
            if (!selectedDisease) return;

            const inputEl = document.getElementById('disease-search-input');
            const clearBtn = document.getElementById('disease-search-clear-btn');
            if (inputEl) inputEl.value = selectedDisease.name;
            if (clearBtn) clearBtn.style.display = 'inline-flex';

            addRecentSearch(selectedDisease.name);
            autocompleteBox.style.display = 'none';
            openDiseaseDetailModal(selectedDisease);
        });
    });
}

function getRecentSearches() {
    try {
        const raw = localStorage.getItem(RECENT_SEARCH_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_SEARCHES) : [];
    } catch {
        return [];
    }
}

function addRecentSearch(term) {
    const dbDisease = findDbDiseaseByName(term);
    if (!dbDisease) return;

    const exactName = String(dbDisease.name).trim();
    const current = getRecentSearches().filter(item => item !== exactName);
    const updated = [exactName, ...current].slice(0, MAX_RECENT_SEARCHES);

    try {
        localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
        console.error('최근 검색어 저장 오류:', e);
    }

    renderRecentSearches();
}

function cleanAndRenderRecentSearches() {
    if (allDbDiseases.length === 0) {
        renderRecentSearches();
        return;
    }

    const filtered = getRecentSearches()
        .map(term => findDbDiseaseByName(term)?.name)
        .filter(Boolean)
        .slice(0, MAX_RECENT_SEARCHES);

    try {
        localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(filtered));
    } catch (e) {
        console.error('최근 검색어 정리 오류:', e);
    }

    renderRecentSearches();
}

function renderRecentSearches() {
    const listEl = document.getElementById('recent-search-list');
    if (!listEl) return;

    const recentList = allDbDiseases.length > 0
        ? getRecentSearches().filter(term => Boolean(findDbDiseaseByName(term)))
        : getRecentSearches();

    if (recentList.length === 0) {
        listEl.innerHTML = '<span class="recent-empty-msg">최근 검색한 질병이 없습니다.</span>';
        return;
    }

    listEl.innerHTML = recentList.map(term => `
        <button type="button" class="recent-search-chip" data-term="${escapeHtml(term)}">
            <span>${escapeHtml(term)}</span>
        </button>
    `).join('');

    listEl.querySelectorAll('.recent-search-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            const term = chip.dataset.term || '';
            const matched = findDbDiseaseByName(term);
            if (!matched) return;

            const inputEl = document.getElementById('disease-search-input');
            const clearBtn = document.getElementById('disease-search-clear-btn');

            if (inputEl) inputEl.value = matched.name;
            if (clearBtn) clearBtn.style.display = 'inline-flex';

            addRecentSearch(matched.name);
            openDiseaseDetailModal(matched);
        });
    });
}

// =============================================================
//  2. 저장한 나의 질병 카드 목록 조회 / 삭제 / 상세 팝업
// =============================================================
async function loadMyDiseases() {
    const listWrapper = document.getElementById('my-disease-cards');
    if (!listWrapper) return;

    try {
        const response = await fetch(`/api/my-diseases?userId=${TEMP_USER_ID}`);
        if (!response.ok) {
            throw new Error(`데이터 로드 실패 (HTTP ${response.status})`);
        }

        const rawData = await response.json();
        const myDiseaseList = Array.isArray(rawData)
            ? rawData
            : (Array.isArray(rawData?.data) ? rawData.data : []);

        myDiseaseList.sort((a, b) => getSortTimestamp(b) - getSortTimestamp(a));
        loadedMyDiseases = myDiseaseList;

        if (myDiseaseList.length === 0) {
            listWrapper.innerHTML = `
                <div class="empty-disease-box">
                    <p class="empty-msg">저장된 나의 질병 기록이 없습니다.</p>
                    <button type="button" class="add-card-btn" onclick="location.href='/disease'">+ 지병 추가하러 가기</button>
                </div>
            `;
            return;
        }

        listWrapper.innerHTML = '';

        const cardThemes = [
            { class: 'red', icon: 'fa-solid fa-droplet' },
            { class: 'pink', icon: 'fa-solid fa-heart' },
            { class: 'orange', icon: 'fa-solid fa-wave-square' }
        ];

        myDiseaseList.forEach((item, index) => {
            const theme = cardThemes[index % cardThemes.length];
            const disease = getDiseaseEntity(item);
            const diseaseName = disease?.name || item?.diseaseName || '알 수 없는 질병';
            const categoryName = disease?.category || item?.category || '건강 관리';
            const shortDesc = disease?.description || '등록된 상세 설명이 없습니다.';
            const recordId = getRecordId(item);

            const cardEl = document.createElement('article');
            cardEl.className = `disease-card ${theme.class}`;
            cardEl.dataset.index = String(index);

            cardEl.innerHTML = `
                <button type="button" class="card-delete-btn" aria-label="${escapeHtml(diseaseName)} 삭제" title="삭제">
                    <i class="fa-solid fa-xmark"></i>
                </button>
                <div class="disease-card-top">
                    <span class="disease-badge"><i class="${theme.icon}"></i> ${escapeHtml(categoryName)}</span>
                </div>
                <h4 class="disease-card-title">${escapeHtml(diseaseName)}</h4>
                <p class="disease-card-desc">${escapeHtml(shortDesc)}</p>
                <span class="disease-card-more">상세 정보 보기 &rsaquo;</span>
            `;

            cardEl.addEventListener('click', () => {
                openDiseaseDetailModal(item);
            });

            const deleteBtn = cardEl.querySelector('.card-delete-btn');
            deleteBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await handleDeleteDisease(recordId, diseaseName);
            });

            listWrapper.appendChild(cardEl);
        });

        const addCard = document.createElement('button');
        addCard.type = 'button';
        addCard.className = 'add-card-btn';
        addCard.innerHTML = `<i class="fa-solid fa-plus"></i><span>질병 추가하기</span>`;
        addCard.addEventListener('click', () => {
            location.href = '/disease';
        });
        listWrapper.appendChild(addCard);

    } catch (error) {
        console.error('My Disease Load Error:', error);
        listWrapper.innerHTML = `
            <div class="empty-disease-box">
                <p class="error-msg">기록을 불러오는 데 실패했습니다. (유저 ID: ${TEMP_USER_ID})</p>
                <button type="button" class="add-card-btn" onclick="loadMyDiseases()">다시 시도</button>
            </div>
        `;
    }
}

async function handleDeleteDisease(recordId, diseaseName) {
    if (!recordId) {
        alert('삭제할 기록 ID를 찾을 수 없습니다.');
        return;
    }

    const confirmed = confirm(`'${diseaseName}' 기록을 삭제하시겠습니까?`);
    if (!confirmed) return;

    try {
        const tokenMeta = document.querySelector('meta[name="_csrf"]');
        const headerMeta = document.querySelector('meta[name="_csrf_header"]');
        const headers = {};
        if (tokenMeta && headerMeta) {
            headers[headerMeta.getAttribute('content')] = tokenMeta.getAttribute('content');
        }

        const response = await fetch(`/api/my-diseases/${encodeURIComponent(recordId)}?userId=${TEMP_USER_ID}`, {
            method: 'DELETE',
            headers
        });

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(`HTTP ${response.status} - ${errText || '삭제 실패'}`);
        }

        await loadMyDiseases();
    } catch (error) {
        console.error('Delete My Disease Error:', error);
        alert(`삭제 중 오류가 발생했습니다.\n(${error.message})`);
    }
}

async function saveDiseaseFromModal() {
    if (!currentModalDisease) return;

    const diseaseEntity = getDiseaseEntity(currentModalDisease);
    const diseaseId = getDiseaseId(currentModalDisease);
    const diseaseName = diseaseEntity?.name || currentModalDisease?.diseaseName || '선택한 질병';

    if (!diseaseId) {
        alert('저장할 질병 ID를 찾을 수 없습니다.');
        return;
    }

    const saveBtn = document.getElementById('modal-save-btn');
    if (saveBtn) saveBtn.disabled = true;

    try {
        const tokenMeta = document.querySelector('meta[name="_csrf"]');
        const headerMeta = document.querySelector('meta[name="_csrf_header"]');
        const headers = { 'Content-Type': 'application/json' };
        if (tokenMeta && headerMeta) {
            headers[headerMeta.getAttribute('content')] = tokenMeta.getAttribute('content');
        }

        const response = await fetch('/api/my-diseases', {
            method: 'POST',
            headers,
            body: JSON.stringify({ diseaseIds: [diseaseId] })
        });

        if (!response.ok) {
            const errText = await response.text();
            throw new Error(errText || `HTTP ${response.status}`);
        }

        alert(`'${diseaseName}'이(가) 나의 질병에 저장되었습니다.`);
        await loadMyDiseases();
    } catch (error) {
        console.error('Modal Save Disease Error:', error);
        alert(`질병 저장 중 오류가 발생했습니다.\n(${error.message})`);
    } finally {
        if (saveBtn) saveBtn.disabled = false;
    }
}

function openDiseaseDetailModal(itemOrDisease) {
    if (!itemOrDisease) return;

    currentModalDisease = itemOrDisease;
    const disease = getDiseaseEntity(itemOrDisease);
    const modal = document.getElementById('disease-detail-modal');
    const titleEl = document.getElementById('modal-disease-title');
    const categoryEl = document.getElementById('modal-disease-category');
    const descEl = document.getElementById('modal-disease-desc');
    const causeEl = document.getElementById('modal-disease-cause');
    const habitsEl = document.getElementById('modal-disease-habits');
    const careEl = document.getElementById('modal-disease-care');

    if (!modal) return;

    const name = disease?.name || itemOrDisease?.diseaseName || '질병 상세 정보';
    const category = disease?.category || itemOrDisease?.category || '건강 정보';
    const description = disease?.description || '등록된 설명이 없습니다.';

    const causes = splitToList(disease?.cause ?? disease?.causes);
    const habits = splitToList(disease?.eating_habits ?? disease?.eatingHabits ?? disease?.habits);
    const cares = splitToList(disease?.care_guide ?? disease?.careGuide ?? disease?.care);

    if (titleEl) titleEl.textContent = name;
    if (categoryEl) categoryEl.textContent = category;
    if (descEl) descEl.textContent = description;

    if (causeEl) {
        causeEl.innerHTML = causes.length
            ? causes.map(c => `<li>${escapeHtml(c)}</li>`).join('')
            : '<li>등록된 원인 정보가 없습니다.</li>';
    }

    if (habitsEl) {
        habitsEl.innerHTML = habits.length
            ? habits.map(h => `<span class="modal-chip habit">${escapeHtml(h)}</span>`).join('')
            : '<span class="modal-empty">등록된 추천 식습관 정보가 없습니다.</span>';
    }

    if (careEl) {
        careEl.innerHTML = cares.length
            ? cares.map(c => `<span class="modal-chip care">${escapeHtml(c)}</span>`).join('')
            : '<span class="modal-empty">등록된 관리 가이드가 없습니다.</span>';
    }

    modal.style.display = 'flex';
}

function closeDiseaseDetailModal() {
    const modal = document.getElementById('disease-detail-modal');
    if (modal) modal.style.display = 'none';
    currentModalDisease = null;
}

function initDiseaseModalEvents() {
    const modal = document.getElementById('disease-detail-modal');
    const closeBtn = document.getElementById('modal-close-btn');
    const saveBtn = document.getElementById('modal-save-btn');
    const confirmBtn = document.getElementById('modal-confirm-btn');

    closeBtn?.addEventListener('click', closeDiseaseDetailModal);
    saveBtn?.addEventListener('click', saveDiseaseFromModal);
    confirmBtn?.addEventListener('click', closeDiseaseDetailModal);

    modal?.addEventListener('click', (e) => {
        if (e.target === modal) closeDiseaseDetailModal();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeDiseaseDetailModal();
    });
}