# Prompts for any AI (ChatGPT, Claude, Gemini, Meta AI…)

The easiest way is in the game itself: **📚 Questions → 📋 Prompt for any AI**. It fills in the blanks for you, adds a list of questions you already have (so the AI doesn't repeat them), and reads the AI's reply.

If you prefer, copy a prompt from here:

1. Replace every **[SQUARE BRACKET]** with what you want (or delete that line).
2. Paste it into any AI chat.
3. Copy the AI's whole reply, then in the game go to **📚 Questions → 📋 Prompt for any AI → Paste the AI's reply here → Check the reply**, untick anything that looks wrong, and press **Add ticked questions**. (Pasting into **➕ Add your own** also works.)

Tips for fresh, unbiased questions:
- Ask for one narrow topic at a time ("Nollywood 2000s", "Book of Judges", "Northern Nigeria history") rather than "Nigeria".
- After a batch, say: *"Give me 15 more, different from these, from other eras and regions."*
- Use two different AIs and mix the results.
- Always read the answers before adding them. AI can be confidently wrong.

## ❓ Quiz

```text
You are writing questions for "Naija Games Night", a family game shown on a TV for a Nigerian family. Players: [WHO IS PLAYING, e.g. kids aged 10+, teens, parents and grandparents in a Christian home].

Write [NUMBER, e.g. 15] multiple-choice quiz questions about: [TOPIC, e.g. Nollywood classics / Book of Acts / Lagos / 1990s Naija music].
Difficulty: [DIFFICULTY: easy / medium / hard / mixed].
Extra wishes: [ANYTHING SPECIFIC, or delete this line]

Rules:
- Every fact must be correct. Only include items you are highly confident about; skip anything disputed, ambiguous or likely to have changed recently.
- Variety and no bias: spread across different eras, regions and ethnic groups of Nigeria, men and women, young and old, and different kinds of question. Don't cluster around one sub-topic or only the most famous examples, and avoid the obvious questions everyone has heard.
- Nigerian context first, but general and world knowledge is welcome. Respectful of every group and faith; Bible quotes use KJV wording.
- Each question has exactly 1 correct answer and 3 wrong answers of the same kind (all states, all years, all singers…), clearly wrong to someone who knows.
- Questions under 120 characters, answers under 40. No "all of the above", no trick questions.

Reply with ONLY a JSON array, no other text and no explanations, in exactly this format:
[
  {"topic": "[TOPIC]", "q": "The question?", "correct": "Right answer", "wrong": ["Wrong 1", "Wrong 2", "Wrong 3"], "fact": "One short fun fact, or empty"}
]
```

## 🐝 Spelling Bee

```text
You are writing questions for "Naija Games Night", a family game shown on a TV for a Nigerian family. Players: [WHO IS PLAYING, e.g. kids aged 10+, teens, parents and grandparents in a Christian home].

Write [NUMBER, e.g. 15] spelling-bee words for: [TOPIC, e.g. words from the Bible / everyday words for teens].
Difficulty: [DIFFICULTY: easy / medium / hard / mixed].
Extra wishes: [ANYTHING SPECIFIC, or delete this line]

Rules:
- Every fact must be correct. Only include items you are highly confident about; skip anything disputed, ambiguous or likely to have changed recently.
- Variety and no bias: spread across different eras, regions and ethnic groups of Nigeria, men and women, young and old, and different kinds of question. Don't cluster around one sub-topic or only the most famous examples, and avoid the obvious questions everyone has heard.
- Nigerian context first, but general and world knowledge is welcome. Respectful of every group and faith; Bible quotes use KJV wording.
- Single English words (British spelling) that are tricky but fair; give a simple meaning (without the word) and a sentence that uses it, ideally with a Nigerian family flavour.
- level is "easy", "medium" or "hard".

Reply with ONLY a JSON array, no other text and no explanations, in exactly this format:
[
  {"word": "necessary", "level": "medium", "meaning": "Needed; essential.", "sentence": "Is all this noise necessary?"}
]
```

## 🕵🏾 Guess the Name

```text
You are writing questions for "Naija Games Night", a family game shown on a TV for a Nigerian family. Players: [WHO IS PLAYING, e.g. kids aged 10+, teens, parents and grandparents in a Christian home].

Write [NUMBER, e.g. 15] "Guess the Name" puzzles in the category: [TOPIC, e.g. Nollywood classics / Book of Acts / Lagos / 1990s Naija music]. Each has 3 or 4 clues, from hardest to easiest, that never contain the answer.
Difficulty: [DIFFICULTY: easy / medium / hard / mixed].
Extra wishes: [ANYTHING SPECIFIC, or delete this line]

Rules:
- Every fact must be correct. Only include items you are highly confident about; skip anything disputed, ambiguous or likely to have changed recently.
- Variety and no bias: spread across different eras, regions and ethnic groups of Nigeria, men and women, young and old, and different kinds of question. Don't cluster around one sub-topic or only the most famous examples, and avoid the obvious questions everyone has heard.
- Nigerian context first, but general and world knowledge is welcome. Respectful of every group and faith; Bible quotes use KJV wording.
- Answers can be people, places, foods, Bible characters, songs, films… whatever fits the category.
- "accept" lists other spellings, nicknames or short forms people might type.

Reply with ONLY a JSON array, no other text and no explanations, in exactly this format:
[
  {"answer": "Chinua Achebe", "accept": ["achebe"], "category": "[TOPIC]", "clues": ["Hardest clue first", "A medium clue", "An easy clue", "Almost gives it away"]}
]
```

