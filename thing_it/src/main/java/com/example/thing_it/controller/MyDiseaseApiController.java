package com.example.thing_it.controller;

import com.example.thing_it.dto.DiseaseSaveRequest;
import com.example.thing_it.entity.Disease;
import com.example.thing_it.entity.MyDisease;
import com.example.thing_it.repository.DiseaseRepository;
import com.example.thing_it.repository.MyDiseaseRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/my-diseases")
@RequiredArgsConstructor
public class MyDiseaseApiController {

    private final MyDiseaseRepository myDiseaseRepository;
    private final DiseaseRepository diseaseRepository;

    // 1. 선택한 질병 목록 DB 저장
    @PostMapping
    public ResponseEntity<?> saveMyDiseases(@RequestBody DiseaseSaveRequest request) {
        // 테스트를 위해 유저 ID를 16번으로 고정
        Long currentUserId = 16L;

        if (request.getDiseaseIds() == null || request.getDiseaseIds().isEmpty()) {
            return ResponseEntity.badRequest().body("저장할 질병이 없습니다.");
        }

        for (Long diseaseId : request.getDiseaseIds()) {
            if (!myDiseaseRepository.existsByUserIdAndDiseaseId(currentUserId, diseaseId)) {
                Disease disease = diseaseRepository.findById(diseaseId).orElse(null);
                if (disease != null) {
                    MyDisease myDisease = new MyDisease();
                    myDisease.setUserId(currentUserId);
                    myDisease.setDisease(disease);
                    myDiseaseRepository.save(myDisease);
                }
            }
        }

        return ResponseEntity.ok("성공적으로 저장되었습니다.");
    }

    // 2. 내 질병 목록 내림차순(최신순) 조회
    @GetMapping
    public ResponseEntity<List<MyDisease>> getMyDiseases() {
        Long currentUserId = 16L;
        List<MyDisease> list = myDiseaseRepository.findAllByUserIdOrderByCreateTimeDesc(currentUserId);
        return ResponseEntity.ok(list);
    }

    // 3. 내 질병 기록 삭제
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteMyDisease(
            @PathVariable("id") Long id,
            @RequestParam(value = "userId", required = false, defaultValue = "16") Long userId
    ) {
        return myDiseaseRepository.findById(id)
                .map(myDisease -> {
                    if (myDisease.getUserId() != null && !myDisease.getUserId().equals(userId)) {
                        return ResponseEntity.status(403).body("본인의 질병 기록만 삭제할 수 있습니다.");
                    }
                    myDiseaseRepository.deleteById(id);
                    return ResponseEntity.ok("삭제되었습니다.");
                })
                .orElseGet(() -> ResponseEntity.notFound().build());
    }
}