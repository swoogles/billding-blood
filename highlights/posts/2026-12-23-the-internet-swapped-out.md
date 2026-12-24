# Swapping out the internet for a test
app: Lists
source: server/classifier_tests.blood@370cf54

Code that calls Claude says so in its signature: it needs an http.Client. So a test provides a pretend one, and nothing in the code under test changes. Here the pretend Claude invents a section that doesn't exist, and the answer is thrown away.

```blood
for choice in ["Produce", "invented"] {
    let body = std.json.encode(DecisionReply { stop_reason: "end_turn", content: [AnswerBlock { text: .Some(std.json.encode(Decision { choice: choice.clone() })) }] })
    provide { http.Client.Stub(http.ClientStubConfig { routes: [replying(CLAUDE_MESSAGES, 200, body)] }) } {
        let answer = c.decide("pick", "apple", ["Produce"])
        assert answer.is_some() == (choice == "Produce")
    }
}
```
