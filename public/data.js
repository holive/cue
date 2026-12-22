// Each topic has a question, an assumption and an alternative.
// Titles and explanations are scripted examples, independent of any user input.
const topics=[
 [
  ['What would a good outcome look like?','Agree on one result you could both recognize.','Two people can agree on a problem while picturing different solutions. Ask for an example of what would change.'],
  ['Is everyone solving the same problem?','Ask each person to describe the issue in their own words.','A shared label can hide different expectations about the outcome.'],
  ['Start with a real example','Walk through the last time this went wrong.','A concrete example often reveals a missing step or a handoff that nobody owns.']
 ],
 [
  ['What needs to be ready by Friday?','Find out what has to work on day one and what can wait.','Friday might be a review, a trial or a firm commitment. Each one requires a different level of preparation.'],
  ['Is Friday a firm deadline?','Check who set the date and what happens if it slips.','A preferred date can sound like a fixed constraint. Confirm the consequence before trading off quality or scope.'],
  ['Could you start with a smaller trial?','Try one group on Friday and expand after their feedback.','A trial can expose a problem early while keeping the first commitment small. Check who can participate.']
 ],
 [
  ['Who needs to be in the first group?','Pick people who can test the key steps and give feedback.','An easy test with familiar users can miss the problems that new users face.'],
  ['Will one team be representative?','Check whether the other teams work differently.','A small test is easier to run, but its results may depend on who takes part.'],
  ['Invite one person from each team','Keep the group small while covering different ways of working.','Ask each participant to bring one real example they can try without help.']
 ],
 [
  ['Who can approve the change?','Confirm a decision maker and a backup before Friday.','Reviewers and approvers often have different responsibilities. Ask for one person who can make the call.'],
  ['Has the reviewer agreed to the timing?','Check availability before relying on a same-day review.','A name on a plan does not confirm that person has time to take a decision.'],
  ['Arrange an early review','Send the open questions today so the final review is shorter.','Give the reviewer a short list of decisions and a date for any objections.']
 ],
 [
  ['How will you decide whether to expand?','Agree on a result that would justify the next step.','Collecting feedback helps only if you know how you will use it to make a decision.'],
  ['Will silence count as success?','Ask people to confirm that they actually tried the change.','A quiet channel might mean low participation. Record who attempted each step.'],
  ['Schedule a short debrief','Compare what people tried, what worked and where they got stuck.','A debrief lets people explain workarounds that a simple pass or fail would miss.']
 ],
 [
  ['When should we check back in?','Agree on the next conversation while everyone is here.','A date gives each owner a point to work toward and makes missing information visible.'],
  ['Does every next step have an owner?','Read back the actions and let each person confirm theirs.','An action assigned to the whole group is easy to overlook.'],
  ['Send a brief written recap','Separate decisions from open questions and include the next review date.','This gives everyone a chance to correct misunderstandings before work starts.']
 ]
];
export const lines=[
 [225,0,'We keep losing time between teams. I’d like to try a different approach.',0],
 [235,1,'What would a good outcome look like?',0],
 [243,0,'Everyone would know what to do next without asking around.',0],
 [250,1,'Do you have a date in mind?',0],
 [258,0,'I was hoping we could have *everything ready by Friday*. Is that realistic?',1],
 [275,1,'What actually needs to be ready that day?',1],
 [287,0,'It could be a trial. We could start with *just one team*.',2],
 [304,1,'Do the other teams follow the same steps?',2],
 [317,0,'Mostly. But we still need someone to *sign off on the change*.',3],
 [334,1,'Who usually handles approval?',3],
 [345,0,'Our lead handles it. I’ll check their calendar today.',3],
 [358,0,'Then we’ll see how it goes and *decide whether to expand*.',4],
 [375,1,'What would tell you the trial worked?',4],
 [387,0,'If they can finish without asking for help. I can collect that feedback.',5],
 [405,1,'Let’s confirm owners and a time to follow up.',5],
 [416,0,'I’ll send invitations today and book a review for Monday.',5]
];
const bases=[
 {name:'General',body:''},
 {name:'Project notes',example:true,body:'Friday is reserved for a trial. The full rollout date is still open.\nThe first group includes two new team members.\nThe project lead is away on Friday. Schedule approval by Thursday.\nFeedback from the trial is due on Monday.\nThe goal is to complete the handoff without help.'},
 {name:'Team guidelines',example:true,body:'For each deadline, document the scope and owner before confirming a date.\nChoose a test group with a mix of experience levels.\nApproval requires a named reviewer and a backup.\nBefore expanding a trial, ask each participant to complete one task without help.\nSend a recap of decisions and open questions within one day.'}
];
const referenceIndex=[4,0,1,2,3,4];
const modes=['Ask a question','Check assumptions','Explore options'];
const labels=['Ask next','Check this','Consider this'];
export { topics, bases, referenceIndex, modes, labels };
