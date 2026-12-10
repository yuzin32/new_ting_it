package com.example.thing_it.controller;

import com.example.thing_it.entity.Disease;
import com.example.thing_it.repository.DiseaseRepository;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;

@Controller
@RequiredArgsConstructor
public class MainController {

    private final DiseaseRepository diseaseRepository;

    @GetMapping({"/", "/disease"})
    public String renderDiseasePage(Model model) {
        model.addAttribute("currentPage", "disease");
        return "/disease";
    }
    @GetMapping("/food")
    public String food(Model model) {
        // DB에서 질병 전체 조회
        List<Disease> diseases = diseaseRepository.findAll();
        List<String> diseasesCategory = diseaseRepository.findDistinctCategory();
        model.addAttribute("currentPage", "food");
        // Thymeleaf에서 사용할 이름으로 전달
        model.addAttribute("diseasesCategory", diseasesCategory);
        model.addAttribute("diseases", diseases);
        // templates/fragments/food.html 반환
        return "/food";
    }
    @GetMapping({ "/mypage"})
    public String mypage() {
        return "/mypage";
    }
    @GetMapping("/login")
    public String login(
            @RequestParam(required = false) String error,
            HttpSession session,
            Model model) {

        if (error != null) {
            model.addAttribute("loginError",
                    session.getAttribute("loginError"));

            session.removeAttribute("loginError");
        }

        return "login";
    }
    @GetMapping("/signup")
    public String signupForm() {
        return "signup";
    }
    @GetMapping({"/mypage/my_disease"})
    public String myDisease() { return "my_disease"; }
    @GetMapping({"/mypage/user_info"})
    public String userInfo() { return "user_info"; }
}