// =============================================================
//  전역 상태 변수 관리
// =============================================================
let currentOrganKey = null;            // 현재 선택된 부위 (초기값 null)
let currentDiseaseIndex = null;        // 선택된 질병 인덱스 (초기값 null: 미선택)
let currentLoadedDiseases = [];        // API로 로드된 질병 목록
let renderRequestId = 0;               // 부위를 빠르게 연속 클릭할 때 늦게 도착한 응답 무시용

// [수정] 이름 Set + ID Set 두 개를 따로 관리하면 삭제 시 어긋나므로 Map 하나로 통합 (id → name)
const selectedDiseases = new Map();

// [수정] 같은 부위 데이터를 여러 번 요청하지 않도록 캐시 (Promise 캐싱)
const diseaseCache = new Map();

// =============================================================
//  DOM 요소 획득
// =============================================================
const organBtns = document.querySelectorAll('.organ-btn');
const organNameEl = document.getElementById('organ-name');
const organDescEl = document.getElementById('organ-desc');
const organIconEl = document.getElementById('organ-icon');
const totalCountEl = document.getElementById('total-count');
const diseasePillsEl = document.getElementById('disease-pills');
const diseaseBoxEl = document.getElementById('disease-box');
const diseasePlaceholderEl = document.getElementById('disease-placeholder');
const summaryTrackEl = document.getElementById('summaryTrack');
const bannerFeaturesEl = document.getElementById('banner-features');

const initialPlaceholder = document.getElementById('initial-placeholder');
const diseaseDetailContainer = document.getElementById('disease-detail-container');

const addDiseaseBtn = document.getElementById('add-disease-btn');
const selectedChipsWrapper = document.getElementById('selected-chips-wrapper');
const goFoodBtn = document.getElementById('go-food-btn');

// [추가] 등록 완료 모달 요소
const diseaseSuccessModal = document.getElementById('disease-success-modal');
const modalYesBtn = document.getElementById('modal-yes-btn');
const modalNoBtn = document.getElementById('modal-no-btn');

// =============================================================
//  부위 정보: JS에 하드코딩하지 않고 HTML 부위 버튼에서 읽어옴
// =============================================================
const organList = Array.from(organBtns).map(btn => {
    const name = btn.querySelector('span')?.textContent.trim() || btn.dataset.organ;
    return {
        key: btn.dataset.organ,
        name,
        icon: btn.querySelector('i')?.className || 'fa-solid fa-notes-medical',
        desc: btn.dataset.desc || '',
        dbCategory: btn.dataset.category || name
    };
});
const organMap = new Map(organList.map(o => [o.key, o]));

// =============================================================
//  공통 유틸 함수
// =============================================================

function getOrganMeta(organKey) {
    return organMap.get(organKey) || { key: organKey, name: organKey, icon: "fa-solid fa-notes-medical", desc: "", dbCategory: organKey };
}

function getDiseaseName(disease) {
    return typeof disease === 'object' && disease !== null ? disease.name : disease;
}
function getDiseaseId(disease) {
    return typeof disease === 'object' && disease !== null ? disease.id : disease;
}

function splitList(text) {
    return text ? text.split(',').map(s => s.trim()).filter(Boolean) : [];
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function fetchDiseases(dbCategory) {
    if (!diseaseCache.has(dbCategory)) {
        const promise = fetch(`/api/diseases/${encodeURIComponent(dbCategory)}`)
            .then(res => {
                if (!res.ok) throw new Error('데이터 로드 실패');
                return res.json();
            })
            .catch(err => {
                diseaseCache.delete(dbCategory);
                throw err;
            });
        diseaseCache.set(dbCategory, promise);
    }
    return diseaseCache.get(dbCategory);
}

function selectOrgan(organKey) {
    if (!organKey) return;
    currentOrganKey = organKey;
    updateActiveStates(organKey);
    renderOrganDetail(organKey);
}

// =============================================================
//  초기화 실행
// =============================================================
document.addEventListener('DOMContentLoaded', () => {
    if (initialPlaceholder) initialPlaceholder.style.display = 'flex';
    if (diseaseDetailContainer) diseaseDetailContainer.style.display = 'none';

    organBtns.forEach(btn => btn.classList.remove('active'));

    initAllSummaryCards();
    initEventListeners();
    initSlider();
    renderSelectedChips();
});

// =============================================================
//  이벤트 리스너 등록
// =============================================================
function initEventListeners() {
    // 1. 인체 부위 버튼 클릭
    organBtns.forEach(btn => {
        btn.addEventListener('click', () => selectOrgan(btn.getAttribute('data-organ')));
    });

    // 2. [지병 추가하기] 버튼 클릭
    if (addDiseaseBtn) {
        addDiseaseBtn.addEventListener('click', () => {
            const diseaseObj = currentDiseaseIndex !== null ? currentLoadedDiseases[currentDiseaseIndex] : null;
            if (!diseaseObj) {
                alert('추가할 질병을 먼저 선택해주세요.');
                return;
            }
            const diseaseName = getDiseaseName(diseaseObj);
            const diseaseId = getDiseaseId(diseaseObj);
            if (diseaseName) addDiseaseChip(diseaseName, diseaseId);
        });
    }

    // 3. [관련 식재료 보기] 버튼 클릭
    if (goFoodBtn) {
        goFoodBtn.addEventListener('click', () => {
            const diseaseList = Array.from(selectedDiseases.keys()).join(',');
            location.href = diseaseList
                ? `/food?diseases=${encodeURIComponent(diseaseList)}`
                : '/food';
        });
    }

    // 4. [마이페이지에 추가하기] 버튼 클릭 → DB 저장 API 호출
    const recommendBtn = document.getElementById('recommend-btn');
    if (recommendBtn) {
        recommendBtn.addEventListener('click', async () => {
            if (selectedDiseases.size === 0) {
                alert('최소 한 개 이상의 지병을 추가해주세요.');
                return;
            }

            const idsArray = Array.from(selectedDiseases.keys());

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
                    body: JSON.stringify({ diseaseIds: idsArray })
                });

                if (response.ok) {
                    // [수정] 기본 alert 대신 커스텀 팝업 모달 표시
                    if (diseaseSuccessModal) {
                        diseaseSuccessModal.style.display = 'flex';
                    }
                } else {
                    const errorMsg = await response.text();
                    alert("저장 실패: " + errorMsg);
                }
            } catch (error) {
                console.error("DB 저장 에러:", error);
                alert("서버 통신 중 오류가 발생했습니다.");
            }
        });
    }

    // 5. [추가] 등록 완료 모달 '네' / '아니오' 버튼 이벤트
    if (modalYesBtn) {
        modalYesBtn.addEventListener('click', () => {
            location.href = 'http://localhost:8080/mypage/my_disease';
        });
    }

    if (modalNoBtn) {
        modalNoBtn.addEventListener('click', () => {
            if (diseaseSuccessModal) {
                diseaseSuccessModal.style.display = 'none';
            }
        });
    }

    // 4. [지병 맞춤 추천받기] 버튼 클릭 시 (마이페이지 연동, 알림 띄우기)
    const recommendBtn = document.getElementById('recommend-btn');
    if (recommendBtn) {
        recommendBtn.addEventListener('click', () => {
            if (selectedDiseases.size === 0) {
                alert('최소 한 개 이상의 지병을 추가해주세요.');
                return;
            }

            // Set 객체를 배열로 변환 후 localStorage에 저장
            const diseasesArray = Array.from(selectedDiseases);
            const idsArray = Array.from(selectedDiseasesID);

            localStorage.setItem('userSelectedDiseases', JSON.stringify(diseasesArray));
            localStorage.setItem('userSelectedDiseaseIDs', JSON.stringify(idsArray));

            // Whitelabel Error Page 방지를 위해 페이지 이동 없이 알림 팝업 출력
            alert("마이페이지의 '나의 질병'에 성공적으로 등록되었습니다!");
        });
    }
}

function updateActiveStates(organKey) {
    organBtns.forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-organ') === organKey));
    document.querySelectorAll('.summary-item').forEach(item =>
        item.classList.toggle('active', item.getAttribute('data-organ') === organKey)
    );
}

// =============================================================
//  질병 데이터 렌더링 (API)
// =============================================================
async function renderOrganDetail(organKey) {
    const requestId = ++renderRequestId;

    if (initialPlaceholder) initialPlaceholder.style.display = 'none';
    if (diseaseDetailContainer) diseaseDetailContainer.style.display = 'block';

    currentDiseaseIndex = null;
    currentLoadedDiseases = [];
    if (diseaseBoxEl) diseaseBoxEl.style.display = 'none';
    if (diseasePlaceholderEl) diseasePlaceholderEl.style.display = 'block';
    if (bannerFeaturesEl) bannerFeaturesEl.innerHTML = '';
    if (diseasePillsEl) diseasePillsEl.innerHTML = '';

    const meta = getOrganMeta(organKey);

    if (organNameEl) organNameEl.textContent = meta.name;
    if (organDescEl) organDescEl.textContent = meta.desc;
    if (organIconEl) organIconEl.innerHTML = `<i class="${meta.icon}"></i>`;

    try {
        const diseases = await fetchDiseases(meta.dbCategory);

        if (requestId !== renderRequestId) return;

        currentLoadedDiseases = diseases;
        if (totalCountEl) totalCountEl.textContent = `총 ${diseases.length}개`;

        if (diseasePillsEl) {
            diseases.forEach((disease, index) => {
                const button = document.createElement('button');
                button.className = 'pill-btn';
                button.innerHTML = `<i class="${meta.icon}"></i><span>${escapeHtml(getDiseaseName(disease))}</span>`;

                button.addEventListener('click', () => {
                    currentDiseaseIndex = index;
                    renderDiseasePillActive();

                    if (diseasePlaceholderEl) diseasePlaceholderEl.style.display = 'none';
                    if (diseaseBoxEl) diseaseBoxEl.style.display = 'block';

                    renderDiseaseDetail(disease);
                });

                diseasePillsEl.appendChild(button);
            });
        }
    } catch (error) {
        if (requestId !== renderRequestId) return;
        console.error('Data fetch error:', error);
        if (totalCountEl) totalCountEl.textContent = '총 0개';
        if (diseasePlaceholderEl) diseasePlaceholderEl.style.display = 'none';
        if (diseaseBoxEl) {
            diseaseBoxEl.style.display = 'block';
            diseaseBoxEl.innerHTML = '<p class="error-msg">데이터를 불러오는 중 오류가 발생했습니다.</p>';
        }
    }
}

function renderDiseasePillActive() {
    if (!diseasePillsEl) return;
    diseasePillsEl.querySelectorAll('.pill-btn').forEach((btn, index) => {
        btn.classList.toggle('active', index === currentDiseaseIndex);
    });
}

function renderDiseaseDetail(disease) {
    if (!diseaseBoxEl || !disease) return;

    const causes = splitList(disease.cause);
    const habits = splitList(disease.eating_habits);
    const cares = splitList(disease.care_guide);

    const causesHtml = causes.map(c => `<li>${escapeHtml(c)}</li>`).join('');
    const habitsHtml = habits.map(h => `<div class="habit-card"><i class="fa-solid fa-utensils"></i><span>${escapeHtml(h)}</span></div>`).join('');
    const careHtml = cares.map(c => `<div class="care-card"><i class="fa-solid fa-notes-medical"></i><span>${escapeHtml(c)}</span></div>`).join('');

    diseaseBoxEl.innerHTML = `
    <div class="disease-box-header">
      <div>
        <h3 class="disease-name">${escapeHtml(disease.name)}</h3>
        <p class="disease-short">${escapeHtml(disease.description)}</p>
      </div>
      <div class="disease-icon-lg"><i class="fa-solid fa-stethoscope"></i></div>
    </div>
    <div class="info-block">
      <h5>주요 원인</h5>
      <ul class="inline-bullet-list">${causesHtml || '<li>등록된 원인 정보가 없습니다.</li>'}</ul>
    </div>
    <div class="info-block">
      <h5>추천 식습관</h5>
      <div class="habit-cards">${habitsHtml || '<p class="no-info">등록된 식습관 정보가 없습니다.</p>'}</div>
    </div>
    <div class="info-block">
      <h5>관리 방법</h5>
      <div class="care-cards">${careHtml || '<p class="no-info">등록된 관리 가이드가 없습니다.</p>'}</div>
    </div>`;

    if (bannerFeaturesEl) {
        const features = [
            { icon: 'fa-magnifying-glass-chart', title: '원인 관리', text: causes[0] || '정기적인 검진으로 건강을 관리하세요.' },
            { icon: 'fa-seedling', title: '추천 식습관', text: habits[0] || '균형 잡힌 식사가 예방의 핵심입니다.' },
            { icon: 'fa-person-running', title: '관리 가이드', text: cares[0] || '꾸준한 생활습관 개선이 필요합니다.' }
        ];
        bannerFeaturesEl.innerHTML = features.map(f => `
        <div class="feature-item">
          <i class="fa-solid ${f.icon}"></i>
          <div>
            <strong>${f.title}</strong>
            <p>${escapeHtml(f.text)}</p>
          </div>
        </div>`).join('');
    }
}

// =============================================================
//  질병 칩(Tag) 추가/삭제 및 카운트 업데이트
// =============================================================
function addDiseaseChip(diseaseName, diseaseId) {
    if (selectedDiseases.has(diseaseId)) {
        alert(`'${diseaseName}'은(는) 이미 추가되어 있습니다.`);
        return;
    }
    selectedDiseases.set(diseaseId, diseaseName);
    renderSelectedChips();
}

<<<<<<< HEAD
// Map이나 객체 형태로 관리하면 더 깔끔하지만, 현재 구조에 맞춰 연동합니다.
function removeDiseaseChip(diseaseName) {
    selectedDiseases.delete(diseaseName);
    // 만약 이름으로 ID 매핑을 찾기 어렵다면 현재 로드된 질병 목록에서 찾아 삭제하거나
    // 칩 생성 시 data 속성으로 id를 넣어두는 방법도 좋습니다.
    // 여기서는 간단히 전체 재확인 또는 단순 삭제 처리
=======
function removeDiseaseChip(diseaseId) {
    selectedDiseases.delete(diseaseId);
>>>>>>> c49ead472b70b9a5f6835c8176477de80f0f31ff
    renderSelectedChips();
}

function renderSelectedChips() {
    const countBadge = document.getElementById('selected-count-text');
    if (countBadge) {
        countBadge.textContent = `선택된 지병 : ${selectedDiseases.size}개`;
    }

    if (!selectedChipsWrapper) return;

    if (selectedDiseases.size === 0) {
        selectedChipsWrapper.innerHTML = '<span class="empty-msg">추가된 지병이 없습니다.</span>';
        return;
    }

    selectedChipsWrapper.innerHTML = '';
    selectedDiseases.forEach((name, id) => {
        const chip = document.createElement('div');
        chip.className = 'disease-chip';
        chip.innerHTML = `
            <span>${escapeHtml(name)}</span>
            <button class="chip-remove-btn" aria-label="${escapeHtml(name)} 삭제"><i class="fa-solid fa-xmark"></i></button>
        `;

        chip.querySelector('.chip-remove-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            removeDiseaseChip(id);
        });

        selectedChipsWrapper.appendChild(chip);
    });
}

// =============================================================
//  하단 슬라이더 로직
// =============================================================
async function initAllSummaryCards() {
    if (!summaryTrackEl) return;
    summaryTrackEl.innerHTML = '';

    const results = await Promise.all(
        organList.map(meta =>
            fetchDiseases(meta.dbCategory).catch(error => {
                console.error(`Summary card fetch error [${meta.key}]:`, error);
                return [];
            })
        )
    );

    organList.forEach((meta, i) => {
        const organKey = meta.key;
        const diseases = results[i];

        const summaryItem = document.createElement('div');
        summaryItem.className = `summary-item ${organKey === currentOrganKey ? 'active' : ''}`;
        summaryItem.setAttribute('data-organ', organKey);

        const diseaseListHtml = diseases.length > 0
            ? diseases.map(d => `<li>${escapeHtml(getDiseaseName(d))}</li>`).join('')
            : '<li>등록된 질병 없음</li>';

        summaryItem.innerHTML = `
            <div class="summary-head">
                <i class="${meta.icon}"></i>
                <h4>${meta.name}</h4>
            </div>
            <ul>${diseaseListHtml}</ul>
        `;

        summaryItem.addEventListener('click', () => {
            if (summaryTrackEl.dataset.dragged === 'true') return;
            selectOrgan(organKey);
            document.querySelector('.content-grid')?.scrollIntoView({ behavior: 'smooth' });
        });

        summaryTrackEl.appendChild(summaryItem);
    });
}

function initSlider() {
    const slider = document.getElementById('summaryWrapper');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');

    if (!slider) return;

    const scrollAmount = 350;

    prevBtn?.addEventListener('click', () => slider.scrollBy({ left: -scrollAmount, behavior: 'smooth' }));
    nextBtn?.addEventListener('click', () => slider.scrollBy({ left: scrollAmount, behavior: 'smooth' }));

    let isDown = false;
    let startX;
    let scrollLeft;

    slider.addEventListener('mousedown', (e) => {
        isDown = true;
        if (summaryTrackEl) summaryTrackEl.dataset.dragged = 'false';
        slider.style.cursor = 'grabbing';
        slider.style.scrollBehavior = 'auto';
        startX = e.pageX - slider.offsetLeft;
        scrollLeft = slider.scrollLeft;
    });

    const stopDragging = () => {
        if (!isDown) return;
        isDown = false;
        slider.style.cursor = 'pointer';
        slider.style.scrollBehavior = 'smooth';
    };

    slider.addEventListener('mouseleave', stopDragging);
    slider.addEventListener('mouseup', stopDragging);

    slider.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - slider.offsetLeft;
        const walk = (x - startX) * 1.5;
        if (Math.abs(walk) > 5 && summaryTrackEl) summaryTrackEl.dataset.dragged = 'true';
        slider.scrollLeft = scrollLeft - walk;
    });
}