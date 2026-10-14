export function rotateQuestions(pool, previous = [], random = Math.random) {
 const shuffled = [...pool];
 for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
 // Bring in a question absent from the previous attempt, including a new opener.
 const fresh = shuffled.findIndex(q=>!previous.includes(q.id));
 if(fresh>0)[shuffled[0],shuffled[fresh]]=[shuffled[fresh],shuffled[0]];
 return shuffled.slice(0,5);
}
