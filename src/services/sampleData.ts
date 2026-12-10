import { PyqPaper } from '@/types/planner';

let idCounter = 1;

export function createEmptyPyq(prefix = 'pyq'): PyqPaper {
  idCounter += 1;
  return {
    id: `${prefix}_${Date.now()}_${idCounter}`,
    title: '',
    content: '',
  };
}

export const SAMPLE_SYLLABUS = `Course: Operating Systems (CS301)

Unit 1: Process Management & CPU Scheduling
- Process states, PCB, context switching
- Threads (user-level vs kernel-level), multithreading models
- CPU scheduling algorithms: FCFS, SJF, SRTF, Round Robin, Priority Scheduling

Unit 2: Process Synchronization & Deadlocks
- Critical section problem, Peterson's solution, semaphores, monitors
- Classic synchronization problems: Producer-Consumer, Readers-Writers, Dining Philosophers
- Deadlock characterization, Banker's algorithm, deadlock detection and recovery

Unit 3: Memory Management & Virtual Memory
- Paging, segmentation, TLB, multi-level page tables
- Demand paging, page fault handling, thrashing
- Page replacement algorithms: FIFO, Optimal, LRU

Unit 4: File Systems & Disk Scheduling
- File allocation methods: contiguous, linked, indexed
- Free space management, inode structure
- Disk scheduling: FCFS, SSTF, SCAN, C-SCAN`;

export function createSamplePyqs(): PyqPaper[] {
  return [
    {
      id: `sample_2024_${Date.now()}`,
      title: '2024 End-Semester Exam',
      content: `Q1. (a) Explain the five-state process transition diagram with neat labels.
(b) Given arrival and burst times for 4 processes, calculate average waiting time using SRTF and Round Robin (quantum = 2 ms).
Q2. (a) State the four Coffman conditions for deadlock.
(b) Apply Banker's algorithm to check whether the given system state is safe.
Q3. Explain LRU and Optimal page replacement algorithms with a reference string example and count page faults.
Q4. Compare contiguous, linked, and indexed file allocation methods with advantages and drawbacks.`,
    },
    {
      id: `sample_2023_${Date.now() + 1}`,
      title: '2023 End-Semester Exam',
      content: `Q1. Differentiate between user-level threads and kernel-level threads. Why is context switching faster between threads than processes?
Q2. Write semaphore-based pseudocode for the Bounded-Buffer Producer-Consumer problem.
Q3. (a) What is thrashing? How does the working-set model prevent thrashing?
(b) Explain how a Translation Lookaside Buffer (TLB) improves effective memory access time.
Q4. A disk queue has requests at tracks 98, 183, 37, 122, 14, 124, 65, 67 with head at 53. Compute total head movement using SCAN and C-SCAN.`,
    },
    {
      id: `sample_2022_${Date.now() + 2}`,
      title: '2022 Supplementary Exam',
      content: `Q1. Compare FCFS, SJF, and Priority CPU scheduling algorithms. Explain the starvation problem and aging.
Q2. Solve the Readers-Writers problem using binary semaphores without starving writers.
Q3. Explain demand paging and step-by-step handling of a page fault by the operating system.
Q4. Describe Unix inode structure and explain how direct and indirect blocks support large files.`,
    },
  ];
}
