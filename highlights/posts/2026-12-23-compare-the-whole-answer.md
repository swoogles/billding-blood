# Write down the answer, and compare
app: Lines
source: lines/lines_tests.blood@247b942

Reading a play's script gives headings, stage directions and speeches, each with its own parts. A test can write out the block it expects and compare the whole thing at once, however deep it goes. The expected value reads like the script.

```blood
test "reads the title, headings, directions and speeches, with continuation lines" {
    let s = parse(SAMPLE)
    assert s.title == "Hamlet"
    assert s.blocks[0] == Block.Heading { level: 2, text: "ACT I" }
    assert s.blocks[2] == Block.Direction("(Enter BERNARDO and FRANCISCO)")
    assert s.blocks[4] == Block.Speech {
        speakers: ["FRANCISCO"],
        lines: ["For this relief much thanks: 'tis bitter cold,", "And I am sick at heart.", "(Exit)"],
    }
}
```
