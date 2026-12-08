package com.repopilot.demo;

import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;

public class RepositoryController {
    @GetMapping("/api/repos")
    public List<String> listRepos() {
        return List.of("repopilot");
    }

    public int countItems(List<String> items) {
        return items.size();
    }
}
