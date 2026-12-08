/* Educational context only. Game effects remain defined by engine.js. */
globalThis.ISLAND_KNOWLEDGE = {
  cards: {
    supply: {
      title: '補給要走完最後一哩',
      body: [
        '救援補給包含規劃、採購、運輸、倉儲與配送；物資到港，仍不代表已送到需要的人手上。',
        '世界糧食計畫署會結合陸、海、空運與在地夥伴完成運送。這提醒我們：除了物資數量，也要考慮路線、時間及最後一哩的配送能力。'
      ],
      gameNote: '遊戲以「民生 +2」簡化補給成果；這是設計值，並非真實救援成效的換算。',
      question: '港口已有物資，但偏遠地區仍拿不到，你會先補哪一段配送能力？',
      sources: [
        { label: '世界糧食計畫署 WFP｜Supply chain', url: 'https://www.wfp.org/supply-chain' }
      ]
    },
    repair: {
      title: '先找出中斷，再安排修復',
      body: [
        '通訊中斷時，先知道哪些地區與網路受影響，才有辦法安排搶修順序。國際電信聯盟的災害連線地圖，整合網路連線與中斷資訊，協助政府、業者及救援人員分配修復資源。',
        '通訊恢復也讓受災需求、警示與救援資訊更容易傳遞；因此維修不只換設備，也需要資訊與協調。'
      ],
      gameNote: '遊戲以「通訊 +2」表現修復；在停電地點維修可解除該處本輪優惠暫停，不代表真實修復時程。',
      question: '如果只能先修一處通訊設施，你需要哪些資訊來排定順序？',
      sources: [
        { label: '國際電信聯盟 ITU｜Disaster Connectivity Map', url: 'https://www.itu.int/en/ITU-D/Emergency-Telecommunications/Pages/Disaster-Connectivity-Map.aspx' }
      ]
    },
    verify: {
      title: '查證是回到原始證據',
      body: [
        '訊息被大量轉傳，不等於內容已獲證實。世界衛生組織的資訊判讀建議包括：確認作者與來源、閱讀完整內容、檢查日期，並追查支持主張的證據。',
        '照片與引述也可能離開原本情境。遇到讓人急著分享的消息，可以先找原始資料，再與可信來源交叉核對。'
      ],
      gameNote: '遊戲以「信任 +2」表現查證的作用；真實查證不保證每個人立刻接受或恢復信任。',
      question: '一張沒有日期的災害照片正在流傳，你會先查哪兩件事？',
      sources: [
        { label: '世界衛生組織 WHO｜Let’s flatten the infodemic curve', url: 'https://www.who.int/news-room/spotlight/let-s-flatten-the-infodemic-curve' }
      ]
    },
    cooperate: {
      title: '合作先讓資訊與分工接得上',
      body: [
        '多人投入救援，仍需要共同的資訊與分工。世界糧食計畫署領導的物流集群，在地方量能不足時，協調各組織、共享物流資訊，並提供共同使用的物流服務。',
        '合作也包括危機前的能力準備與事後檢討。重點不只是各自多做一點，而是知道缺口在哪、誰能支援、如何接手。'
      ],
      gameNote: '遊戲把合作準備簡化成「下輪總損失減少 2」，不會額外生產資源，也不是現實減災幅度。',
      question: '兩個團隊都能運送物資，但不知道彼此行程時，要先共享哪些資訊？',
      sources: [
        { label: '世界糧食計畫署 WFP｜Logistics Cluster', url: 'https://www.wfp.org/logistics-cluster' }
      ]
    },
    build: {
      title: '建設是為了讓服務持續',
      body: [
        '韌性建設的目標，是在危機中維持重要服務，而不只是增加設施數量。聯合國減災署指出，能源、運輸、供水和數位通訊等基礎設施，支撐醫療與教育等服務。',
        '投資與規劃必須先理解風險及設施彼此的關聯，思考某一環節中斷時，哪些服務仍需要持續運作。'
      ],
      gameNote: '遊戲建設讓你下輪起在該處出牌少付 1 預算，每人每輪一次；折扣是呈現前期投資的設計。',
      question: '只能投資一處設施時，你會用哪些標準判斷它能維持哪些重要服務？',
      sources: [
        { label: '聯合國減災署 UNDRR｜Principles for resilient infrastructure', url: 'https://www.undrr.org/publication/principles-resilient-infrastructure' }
      ]
    },
    overload: {
      title: '現實供電有安全界線',
      body: [
        '現實中，「超載」不應被當成恢復通訊的救急技巧。台電提醒，延長線串接或超載可能發熱起火；對設備安全有疑慮時，應由合格人員檢查。',
        '安全的供電需要考量設備限制與專業判斷，不能用遊戲中的恢復點數推論真實設備能承受多少負載。'
      ],
      gameNote: '「通訊 +3、該設施下輪暫停建設優惠」是虛構取捨，並非超載供電的安全方法或真實後果預測。',
      question: '如果想表現「立即恢復，但後續要付出代價」，你會怎麼設計一張不易誤解的牌？',
      sources: [
        { label: '台電基隆區營業處｜颱風災後復電安全注意事項（PDF，第 2 頁）', url: 'https://service.taipower.com.tw/branch/files/file_pool/1/0P315608842096404797/%E9%A2%B1%E9%A2%A8%E7%81%BD%E5%BE%8C%E5%BE%A9%E9%9B%BB%E5%AE%89%E5%85%A8%E6%B3%A8%E6%84%8F%E4%BA%8B%E9%A0%85%28%E8%99%95%E9%95%B7%E6%A0%B8%E5%AE%9A%29.pdf#page=2' }
      ]
    },
    requisition: {
      title: '公平分配不一定是平均分配',
      body: [
        '物資不足時，公平不一定等於每個人分到相同數量。國際紅十字與紅新月運動的公正原則強調，援助應依需要提供，優先照顧處境最急迫的人，而非依國籍、階級或政治立場區分。',
        '這提供討論資源分配的起點：誰最需要、依據是什麼，以及如何向其他人說明優先順序。'
      ],
      gameNote: '遊戲的「民生 +2、信任 −1」用來討論分配取捨；不表示現實的優先分配必然損害信任，也不判定徵用是否合法。',
      question: '兩個地區需要物資，但急迫程度不同，你會如何分配並說明理由？',
      sources: [
        { label: '紅十字與紅新月會國際聯合會 IFRC｜Fundamental Principles（Impartiality）', url: 'https://www.ifrc.org/who-we-are/international-red-cross-and-red-crescent-movement/fundamental-principles' }
      ]
    }
  }
};
