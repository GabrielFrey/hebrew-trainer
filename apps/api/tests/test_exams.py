def test_exam_score_keeps_a_pass_and_the_best_accuracy(client) -> None:
    from tests.helpers import login

    headers = login(client)
    first = client.post("/me/exams", headers=headers, json={"slug": "exam-beginner", "best": 0.7, "passed": False})
    assert first.status_code == 200, first.text
    assert first.json()["passed"] is False
    second = client.post("/me/exams", headers=headers, json={"slug": "exam-beginner", "best": 0.9, "passed": True})
    assert second.status_code == 200
    assert second.json()["passed"] is True
    assert second.json()["best"] == 0.9
    weaker = client.post("/me/exams", headers=headers, json={"slug": "exam-beginner", "best": 0.4, "passed": False})
    assert weaker.json()["passed"] is True
    assert weaker.json()["best"] == 0.9
    listed = client.get("/me/exams", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["exams"][0]["slug"] == "exam-beginner"
